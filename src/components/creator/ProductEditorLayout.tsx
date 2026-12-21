import type { ReactNode } from "react";

type ProductEditorLayoutProps = {
  title?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
};

/**
 * The sections are centred with auto margins, not `justify-center`. Centring
 * the scroll container itself pushes the first section above the scroll
 * origin once the sections are expanded, where it cannot be reached.
 */
const ProductEditorLayout = ({ title, footer, children }: ProductEditorLayoutProps) => (
  <div className="flex min-h-0 min-w-0 flex-1 flex-col">
    {title ? (
      <div className="shrink-0 border-b border-border">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center gap-2 pl-4 pr-14">{title}</div>
      </div>
    ) : null}

    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4">
      <div className="mx-auto my-auto w-full min-w-0 max-w-[46rem]">{children}</div>
    </div>

    {footer ? (
      <div className="shrink-0 border-t border-border">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-end gap-2 px-4 py-3">{footer}</div>
      </div>
    ) : null}
  </div>
);

export default ProductEditorLayout;
