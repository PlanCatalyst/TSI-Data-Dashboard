# Runbook: data refresh (engineer path)

**Routine six-month refresh:** a non-engineer operator runs it from the Azure portal
using the playbook in `docs/playbook/`. No terminal. This runbook covers only
what the playbook does not: provisioning the job, running the pipeline from a
laptop, rollback by hand, forecasts, and frontend deploys.

The pipeline prints one of these as its last line, and the Container Apps Job
reports the matching exit code:

```
PIPELINE RUN COMPLETE: published v1 snapshot <run id>, <n> countries
PIPELINE RUN COMPLETE: dry run, snapshot <run id> written locally, <n> countries
PIPELINE RUN FAILED: <stage> <reason>; previous /v1/ snapshot unchanged
forecasts not published: forecast <phase> <reason>
```

The last form follows a completion line and exits as a success. The scores were
published and the forecasts were removed from the live site (see "Forecasts"
below).

---

## What updates what

| You changed | What to run | Does the live site change? |
|---|---|---|
| Indicator data | The pipeline (job or local), publishing to Blob | Yes, on the next page load. No frontend deploy. |
| Frontend code or copy | `npm run build` plus an SWA deploy | Yes, after the deploy completes. |
| The Blob account or container URL | Both, in that order | Yes, but the frontend rebuild is mandatory. |

The React app fetches `meta.json`, `countries.json` and `timeseries.json` from
Blob at runtime, and `projections.json` when a page first shows a forecast. The
Blob URL is compiled in from `VITE_CONTRACT_BASE_URL`, so changing the location
needs a rebuild; refreshing the data does not.

---

## The Azure job (PlanCatalyst-operable refresh)

`infra/container-apps-job.sh` provisions everything in the resource group it
defines: a private container for ND-GAIN
uploads, a Container Apps environment, the manual job
with a system-assigned identity, the two role assignments (Storage Blob Data
Contributor on the storage account, AcrPull on the registry), and an email
alert on failed executions. Review the variables, export `ALERT_EMAIL`, run it
once from an `az login` session with rights to assign roles.

The job runs the image built by `scripts/acr_build.sh` with these environment
variables, which override `settings.yaml` at run time:

| Variable | Job value | Effect |
|---|---|---|
| `AZURE_STORAGE_ACCOUNT_URL` | the account URL | Enables Azure; identity comes from the default credential chain |
| `NDGAIN_BLOB_CONTAINER` / `NDGAIN_BLOB_PREFIX` | the ND-GAIN source container / `sources/ndgain/` | Newest `.zip` under the prefix is used and logged as `ND-GAIN source:` |
| `PIPELINE_FETCH_RAW` | `true` | Live fetch of UN SDG, World Bank, UNDP, WGI |
| `PIPELINE_UPLOAD_AZURE` / `PIPELINE_PUBLISH_DASHBOARD` | `true` | Validated CSVs to the container at `azure.container_name`, contract JSON to `publish.dashboard_container_name` under `v1` (both in `src/config/settings.yaml`) |

The job does not set `PIPELINE_RUN_FORECASTS`, so `runtime.run_forecasts` in
`src/config/settings.yaml` decides, and it is `true`. The job has 1 CPU and
2 GB; the forecast step's time at that size is in `docs/validation.md`.

No secret is stored anywhere in the job. Locally, the same variables can be
exported to reproduce a job run; with the `AZURE_*` service principal triple in
`.env` the pipeline uses it instead of the managed identity.

---

## Running the pipeline from a laptop

1. `.env` at the repo root with `AZURE_STORAGE_ACCOUNT_URL` and, for the
   service principal path, `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`,
   `AZURE_CLIENT_SECRET`. The pipeline principal holds Storage
   Blob Data Contributor on the public payload container only. Never commit `.env`.
2. `python3 -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt`
3. A clean git tree, so the refreshed fixtures diff is readable.
4. Run, with the toggles as environment variables rather than edits to
   `settings.yaml`:

   ```zsh
   PIPELINE_FETCH_RAW=true PIPELINE_UPLOAD_AZURE=true python3 -m src.pipeline.run_pipeline
   ```

   Set `PIPELINE_UPLOAD_AZURE=false` for a dry run into `data/organized/v1/`.
   `settings.yaml` has `upload_azure: true`, so with the variable unset a run
   that finds `AZURE_STORAGE_ACCOUNT_URL` in `.env` publishes. Forecasts are on
   by default and need no variable.
5. The run stops itself on a blocking data quality finding (stage
   "data validation"). Read `data/interim/validated/data_quality_report.md`,
   log the defect in `docs/data-quality-issues.md`, fix the cause, rerun. To
   run the rules alone against existing scored outputs:

   ```zsh
   python3 -m src.validation
   python3 scripts/clamp_audit.py
   ```

   Anything with a high pinned share is the benchmark clamp at work (see
   `indicators/SCORING_AUDIT.md`), not a bug, but a pillar collapsing to a
   single value is. Do not publish a pillar you know is meaningless.
6. Verify the live endpoint and the console:

   ```zsh
   curl -s "$AZURE_STORAGE_ACCOUNT_URL/$PUBLISH_CONTAINER/v1/meta.json" | head -c 200
   ```

   `AZURE_STORAGE_ACCOUNT_URL` is in `.env`; `PUBLISH_CONTAINER` is
   `publish.dashboard_container_name` from `src/config/settings.yaml`.

   `generatedAt` and `pipelineRunId` must match the completion line. The site
   should log `Loading contract from Azure`, not the local `/v1` fallback.
7. Commit the refreshed `dashboard/public/v1/` fixtures and the regenerated
   clamp audit section. Note the run id in `HANDOFF.md`.

---

## Rollback

Publishing overwrites `/v1/` in place. Keep a dated copy before every live
publish:

```zsh
mkdir -p backups/v1-$(date +%Y%m%d)
for f in meta.json countries.json timeseries.json projections.json; do
  curl -sf --compressed "$AZURE_STORAGE_ACCOUNT_URL/$PUBLISH_CONTAINER/v1/$f" \
    -o "backups/v1-$(date +%Y%m%d)/$f" || echo "not saved: $f"
done
```

`projections.json` is stored compressed; `--compressed` saves it as plain JSON,
which can be uploaded again as it is. It may be absent when the live snapshot
has no forecasts. The other three files must be saved.

**Roll back the data first, then the dashboard.** A dashboard built before
schema 1.3.0 shows an error page when it reads a payload with forecasts
enabled. The current dashboard reads older payloads and shows forecasts as not
available, so a data problem needs only the data step.

1. **Data.** Upload the payload files, then `meta.json` **last**, the same order
   as a publish. The upload needs the pipeline service principal (the `AZURE_*`
   values in `.env`), which holds Storage Blob Data Contributor on the public
   payload container. A personal `az login` with only Owner or Contributor
   cannot write blobs with `--auth-mode login`. From the repo root, with the
   virtual environment active:

   ```zsh
   python3 - backups/v1-<date> <<'PY'
   import sys
   from pathlib import Path

   import yaml
   from azure.storage.blob import BlobServiceClient, ContentSettings
   from dotenv import load_dotenv

   from src.upload.atomic import azure_container_uploader, upload_payloads_then_meta
   from src.upload.azure_credential import account_url, blob_credential, credential_kind

   load_dotenv()
   assert credential_kind() == "service principal", credential_kind()
   backup = Path(sys.argv[1])
   publish = yaml.safe_load(Path("src/config/settings.yaml").read_text())["publish"]
   container = BlobServiceClient(account_url(), credential=blob_credential()).get_container_client(
       publish["dashboard_container_name"])
   settings = ContentSettings(content_type="application/json; charset=utf-8",
                              cache_control="public, max-age=3600")
   names = ["countries.json", "timeseries.json"]
   if (backup / "projections.json").exists():
       names.append("projections.json")
   print(upload_payloads_then_meta(
       azure_container_uploader(container), prefix="v1/",
       payload_files=[(n, (backup / n).read_bytes()) for n in names],
       meta_name="meta.json", meta_bytes=(backup / "meta.json").read_bytes(),
       payload_content_settings=settings, meta_content_settings=settings))
   PY
   ```

   A backup without `projections.json` leaves the newer file in the container.
   The dashboard ignores it, because `meta.json` in the backup has forecasts off.
2. **Check** that `v1/meta.json` has the run id of the backup. Browsers keep
   the files for up to an hour (`max-age=3600`), so wait an hour before step 3.
3. **Dashboard, only if its code is also at fault.** Revert the change on `main`
   through a pull request, then run **Deploy dashboard** again.

The playbook section 6 describes the data step through the portal for the
operator. A contract-breaking change bumps the path to
`/v2/` instead: `docs/data-contract.md` first, then the publisher, then the
frontend.

---

## Scoring rule switch

`scoring.below_benchmark` in `settings.yaml` selects `clamp` (v1) or
`soft_floor` (requirements v2 option B, active as of 2026-11-03). Changing it
changes every score: bump `index_version`, record it in `docs/data-contract.md`
and `indicators/SCORING_AUDIT.md`, run `scripts/clamp_audit.py --write-audit`,
then publish.

---

## Forecasts

Forecasts are on by default (`runtime.run_forecasts: true`) and every refresh
works them out again, from the job or from a laptop. The forecast stage runs
before publish, `publish_dashboard` validates its records, writes
`projections.json` and sets `meta.projections.enabled` to `true`. Contract
authority: `docs/data-contract.md` section 8.

After each refresh, read the end of the log:

- The scorecard before the completion line lists each indicator with its test
  result.
- A last line that starts `forecasts not published:` means the stage failed. The
  scores were published with `meta.projections.enabled: false`, so the live site
  no longer shows forecasts. Fix the cause and run the refresh again, or roll
  back the data.

To publish without forecasts on purpose, set `PIPELINE_RUN_FORECASTS=false` for
one run. The dashboard then keeps the Outlook control visible but disabled, with
the note "Forecasts are not available in this release".

A dashboard built before schema 1.3.0 cannot read a payload with forecasts, so
deploy the dashboard before the first publish that has them.

Atomic order with forecasts: `countries.json`, `timeseries.json`,
`projections.json`, then `meta.json`.

---

## Frontend deploy (code changes only)

CI runs on every push: backend tests, dependency audits, the design token
guardrail (`npm run lint:tokens`), the frontend build, the container build and
CodeQL. Production deploys are intentional: dispatch **Deploy dashboard** from
`main`.

```zsh
gh workflow run deploy-dashboard.yml --ref main
gh run watch <run-id> --compact --exit-status
```

The Static Web App lives in PlanCatalyst's subscription; set `SWA_NAME` and
`RESOURCE_GROUP` to its name and resource group (from the Azure portal). If the deploy fails with
`deployment_token was not provided`, re-set the environment secret without the
value touching a terminal or a file:

```zsh
az staticwebapp secrets list --name "$SWA_NAME" \
  --resource-group "$RESOURCE_GROUP" --query "properties.apiKey" -o tsv \
  | tr -d '\n' | gh secret set AZURE_STATIC_WEB_APPS_API_TOKEN --env production
gh run rerun <run-id> --failed
```

`dashboard/public/staticwebapp.config.json` controls who may frame the
dashboard (`plancatalyst.org`, `*.plancatalyst.org`, Wix editor and preview).

---

## Related

- `docs/playbook/` - the operator-facing refresh document and its screenshots
- `infra/container-apps-job.sh` - job provisioning, roles, alert
- `docs/requirements-v2.md` - the v2 scope this runbook serves
- `docs/data-contract.md` - payload schema; authority when anything disagrees
- `indicators/SCORING_AUDIT.md` - scoring direction, below-benchmark rule, clamp audit
- `HANDOFF.md` - project context and run history
