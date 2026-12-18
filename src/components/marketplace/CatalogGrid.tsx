import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import ProductCard from "@/components/marketplace/ProductCard";
import { RAIL_CHANGE_EVENT } from "@/components/layout/AppNavigationRail";
import { catalogColumnCount, type CatalogProduct } from "@/lib/catalog";

const CARD_DELAY_MS = 40;
const CARDS_PER_WAVE = 8;

type CatalogGridProps = {
  products: CatalogProduct[];
  empty?: ReactNode;
  onPreview?: (id: string) => void;
};

const CatalogGrid = ({ products, empty, onPreview }: CatalogGridProps) => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener(RAIL_CHANGE_EVENT, measure);
    return () => {
      observer.disconnect();
      window.removeEventListener(RAIL_CHANGE_EVENT, measure);
    };
  }, []);

  const columns = catalogColumnCount(width);

  return (
    <div ref={ref} className="w-full min-w-0">
      {!products.length ? (
        empty ?? null
      ) : (
        <div
          className="grid w-full min-w-0"
          style={{
            gridTemplateColumns: `repeat(${columns}, minmax(220px, 1fr))`,
            gap: 24,
          }}
        >
          {products.map((product, index) => (
            <div
              key={product.id}
              className="grid min-w-0 motion-safe:animate-card-in"
              style={{ animationDelay: `${(index % CARDS_PER_WAVE) * CARD_DELAY_MS}ms` }}
            >
              <ProductCard product={product} onPreview={onPreview} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default CatalogGrid;
