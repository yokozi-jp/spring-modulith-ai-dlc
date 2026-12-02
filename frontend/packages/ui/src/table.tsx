import { cn } from "@frontend/ui/lib/utils";
import type { ComponentProps, ReactElement } from "react";

const Table = ({ className, ...props }: ComponentProps<"table">): ReactElement => (
  <div data-slot="table-container" className="relative w-full overflow-x-auto">
    <table
      data-slot="table"
      className={cn("w-full caption-bottom text-sm", className)}
      {...props}
    />
  </div>
);

const TableHeader = ({ className, ...props }: ComponentProps<"thead">): ReactElement => (
  <thead data-slot="table-header" className={cn("[&_tr]:border-b", className)} {...props} />
);

const TableBody = ({ className, ...props }: ComponentProps<"tbody">): ReactElement => (
  <tbody
    data-slot="table-body"
    className={cn("[&_tr:last-child]:border-0", className)}
    {...props}
  />
);

const TableRow = ({ className, ...props }: ComponentProps<"tr">): ReactElement => (
  <tr
    data-slot="table-row"
    className={cn(
      "border-b transition-colors hover:bg-muted/50 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted",
      className,
    )}
    {...props}
  />
);

const TableHead = ({ className, ...props }: ComponentProps<"th">): ReactElement => (
  <th
    data-slot="table-head"
    className={cn(
      "h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-foreground has-[[role=checkbox]]:pr-0",
      className,
    )}
    {...props}
  />
);

const TableCell = ({ className, ...props }: ComponentProps<"td">): ReactElement => (
  <td
    data-slot="table-cell"
    className={cn("p-2 align-middle whitespace-nowrap has-[[role=checkbox]]:pr-0", className)}
    {...props}
  />
);

export { Table, TableBody, TableCell, TableHead, TableHeader, TableRow };
