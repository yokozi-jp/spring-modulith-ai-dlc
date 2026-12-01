export function Stack({ isLoading, label }: { isLoading: boolean; label: string }) {
  return (
    <div className="space-y-2 md:space-x-4">
      <p className={isLoading ? "animate-pulse" : "z-10"}>{label}</p>
      <p className="md:-space-y-1">{label}</p>
      <p className="-z-10">{label}</p>
      <p className="hover:z-5">{label}</p>
    </div>
  );
}
