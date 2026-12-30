type ErrorStateProps = {
  message: string;
  /** Heading; defaults to the whole-dashboard load failure. */
  title?: string;
  onRetry?: () => void;
};

export function ErrorState({ message, title = "Unable to load dashboard data", onRetry }: ErrorStateProps) {
  return (
    <div className="state state--error" role="alert">
      <span className="h2">{title}</span>
      <p className="small">{message}</p>
      {onRetry ? (
        <button type="button" className="btn btn--secondary btn--sm" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}
