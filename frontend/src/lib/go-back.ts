import { useNavigate } from "react-router";

/**
 * After something new is added: back to the page the person came from, without the back button. A page opened directly has
 * nothing before it: it goes to `fallback`, or stays (false) without one.
 */
export function useGoBack() {
  const navigate = useNavigate();
  return (fallback?: string) => {
    if (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0) return navigate(-1), true;
    if (fallback) return navigate(fallback, { replace: true }), true;
    return false;
  };
}
