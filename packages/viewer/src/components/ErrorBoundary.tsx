import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  onError?: (message: string) => void;
  /** Receives the message so the fallback can show it. */
  fallback: (message: string, reset: () => void) => ReactNode;
  children: ReactNode;
  /** Changing this resets the boundary (e.g. a new lesson). */
  resetKey?: unknown;
}

export class ErrorBoundary extends Component<Props, { message: string | null }> {
  override state = { message: null as string | null };

  static getDerivedStateFromError(error: unknown) {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Chalk render error:", message, info.componentStack ?? "");
    this.props.onError?.(message);
  }

  override componentDidUpdate(prev: Props) {
    if (prev.resetKey !== this.props.resetKey && this.state.message !== null) this.setState({ message: null });
  }

  reset = () => this.setState({ message: null });

  override render() {
    return this.state.message !== null ? this.props.fallback(this.state.message, this.reset) : this.props.children;
  }
}
