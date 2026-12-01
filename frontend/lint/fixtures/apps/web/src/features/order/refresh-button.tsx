import { useListOrders } from "@frontend/api/endpoints/ordering/ordering";

export function RefreshButton({ label }: { label: string }) {
  const { refetch } = useListOrders();

  return (
    <button
      type="button"
      onClick={() => {
        void refetch();
      }}
    >
      {label}
    </button>
  );
}
