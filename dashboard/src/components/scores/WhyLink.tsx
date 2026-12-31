import { Link } from "react-router-dom";

import type { WhyTarget } from "../../content/about/links";

/**
 * "Why?" link from a dashboard oddity to its explanation on the About page
 * (REQ9.9). `to` comes from WHY_LINKS, the list of every such target. The short note beside
 * it stays as the tooltip; this carries the long-form answer.
 */
export function WhyLink({ to, label = "Why?" }: { to: WhyTarget; label?: string }) {
  return (
    <Link className="why-link" to={`/about/${to}`}>
      {label}
    </Link>
  );
}
