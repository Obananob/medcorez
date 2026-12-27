import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useOrganization } from "@/hooks/useOrganization";
import { getContrastForeground } from "@/utils/htmlEscape";

type Theme = "light" | "dark";

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
  applyBrandColor: (hex: string | null) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

// Helper to convert hex to HSL format matching Shadcn (e.g., "222.2 47.4% 11.2%")
function hexToHSL(hex: string): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 3 && clean.length !== 6) return "208 60% 45%";

  let r = 0, g = 0, b = 0;
  if (clean.length === 3) {
    r = parseInt(clean[0] + clean[0], 16);
    g = parseInt(clean[1] + clean[1], 16);
    b = parseInt(clean[2] + clean[2], 16);
  } else {
    r = parseInt(clean.slice(0, 2), 16);
    g = parseInt(clean.slice(2, 4), 16);
    b = parseInt(clean.slice(4, 6), 16);
  }

  r /= 255;
  g /= 255;
  b /= 255;
  const cmin = Math.min(r, g, b),
    cmax = Math.max(r, g, b),
    delta = cmax - cmin;
  let h = 0, s = 0, l = 0;

  if (delta === 0) h = 0;
  else if (cmax === r) h = ((g - b) / delta) % 6;
  else if (cmax === g) h = (b - r) / delta + 2;
  else h = (r - g) / delta + 4;

  h = Math.round(h * 60);
  if (h < 0) h += 360;

  l = (cmax + cmin) / 2;
  s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));
  s = +(s * 100).toFixed(1);
  l = +(l * 100).toFixed(1);

  return `${h} ${s}% ${l}%`;
}

function injectPrimaryColor(hex: string | null) {
  const root = document.documentElement;
  if (!hex || !/^#[0-9A-Fa-f]{6}$/.test(hex)) {
    root.style.removeProperty("--primary");
    root.style.removeProperty("--primary-foreground");
    root.style.removeProperty("--ring");
    root.style.removeProperty("--sidebar-primary");
    root.style.removeProperty("--sidebar-primary-foreground");
    root.style.removeProperty("--sidebar-ring");
    return;
  }

  const hslColor = hexToHSL(hex);
  const fgHex = getContrastForeground(hex);
  const fgHsl = hexToHSL(fgHex);

  root.style.setProperty("--primary", hslColor);
  root.style.setProperty("--primary-foreground", fgHsl);
  root.style.setProperty("--ring", hslColor);
  root.style.setProperty("--sidebar-primary", hslColor);
  root.style.setProperty("--sidebar-primary-foreground", fgHsl);
  root.style.setProperty("--sidebar-ring", hslColor);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", hex);
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const { organization } = useOrganization();
  const [theme, setThemeState] = useState<Theme>(() => {
    const stored = localStorage.getItem("medcore-theme");
    if (stored === "light" || stored === "dark") {
      return stored;
    }
    return "light";
  });

  // Handle dark/light mode toggle (per-device preference)
  useEffect(() => {
    const root = window.document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(theme);
    localStorage.setItem("medcore-theme", theme);
  }, [theme]);

  // Apply cached brand color immediately on mount to avoid flash when offline
  useEffect(() => {
    if (!profile?.organization_id) {
      injectPrimaryColor(null);
      return;
    }
    if (organization?.primary_color) {
      injectPrimaryColor(organization.primary_color);
    } else {
      const cached = localStorage.getItem("medcore_brand_color");
      if (cached) injectPrimaryColor(cached);
    }
  }, [profile?.organization_id, organization?.primary_color]);

  const applyBrandColor = (hex: string | null) => {
    if (hex && /^#[0-9A-Fa-f]{6}$/.test(hex)) {
      localStorage.setItem("medcore_brand_color", hex);
    }
    injectPrimaryColor(hex);
  };

  const toggleTheme = () => {
    setThemeState((prev) => (prev === "light" ? "dark" : "light"));
  };

  const setTheme = (newTheme: Theme) => {
    setThemeState(newTheme);
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme, applyBrandColor }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}
