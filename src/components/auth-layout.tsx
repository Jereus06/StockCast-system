import type { ReactNode } from "react";
import { BarChart3, Boxes, TrendingUp } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";

/** The supplied motorshop artwork is decorative; store identity comes from account settings. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="auth-layout">
      <div className="auth-layout__grid">
        <aside className="auth-showcase" aria-label="About StockCast">
          <BrandLogo />
          <div className="auth-showcase__copy">
            <p className="brand-eyebrow">Built for the everyday business</p>
            <h2>
              Keep your store
              <br />
              <span>moving forward.</span>
            </h2>
            <p>Bring sales, inventory, and demand forecasts together in one workspace.</p>
          </div>
          <img
            className="auth-showcase__art"
            src="/brand/motorcycle-parts.png"
            alt=""
            width={1536}
            height={1024}
            decoding="async"
          />
          <div className="auth-showcase__features">
            <span>
              <Boxes aria-hidden="true" /> Stock
            </span>
            <span>
              <BarChart3 aria-hidden="true" /> Sales
            </span>
            <span>
              <TrendingUp aria-hidden="true" /> Forecasts
            </span>
          </div>
        </aside>
        <div className="auth-layout__form">{children}</div>
      </div>
    </main>
  );
}
