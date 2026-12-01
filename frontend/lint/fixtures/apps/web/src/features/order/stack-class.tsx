export function Stack({ label }: { label: string }) {
  return (
    <div className="flex flex-col gap-2 md:flex-row md:gap-4">
      <p className="animate-spin">{label}</p>
      <p className="size-10">{label}</p>
    </div>
  );
}
