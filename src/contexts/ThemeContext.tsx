import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";

type Theme = "light" | "dark";

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

// Helper to convert hex to HSL format matching Shadcn (e.g., "222.2 47.4% 11.2%")
function hexToHSL(hex: string): string {
  let r = 0, g = 0, b = 0;
  if (hex.length === 4) {
    r = parseInt("0x" + hex[1] + hex[1]);
    g = parseInt("0x" + hex[2] + hex[2]);
    b = parseInt("0x" + hex[3] + hex[3]);
  } else if (hex.length === 7) {
    r = parseInt("0x" + hex[1] + hex[2]);
    g = parseInt("0x" + hex[3] + hex[4]);
    b = parseInt("0x" + hex[5] + hex[6]);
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

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const [theme, setThemeState] = useState<Theme>(() => {
    // Check localStorage first, default to light mode
    const stored = localStorage.getItem("medcore-theme");
    if (stored === "light" || stored === "dark") {
      return stored;
    }
    // Default to light mode (not system preference)
    return "light";
  });

  // Handle dark/light mode toggle
  useEffect(() => {
    const root = window.document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(theme);
    localStorage.setItem("medcore-theme", theme);
  }, [theme]);

  // Handle global primary color injection based on organization
  useEffect(() => {
    async function fetchOrgColor() {
      if (!profile?.organization_id) {
        // Reset to default if no organization (MedCore default cyan)
        document.documentElement.style.removeProperty('--primary');
        document.documentElement.style.removeProperty('--ring');
        document.documentElement.style.removeProperty('--sidebar-primary');
        document.documentElement.style.removeProperty('--sidebar-ring');
        return;
      }

      try {
        const { data, error } = await supabase
          .from("organizations")
          .select("primary_color")
          .eq("id", profile.organization_id)
          .single();

        if (error) {
          console.error("Error fetching org color:", error);
          return;
        }

        if (data && data.primary_color) {
          const hslColor = hexToHSL(data.primary_color);
          document.documentElement.style.setProperty('--primary', hslColor);
          document.documentElement.style.setProperty('--ring', hslColor);
          document.documentElement.style.setProperty('--sidebar-primary', hslColor);
          document.documentElement.style.setProperty('--sidebar-ring', hslColor);
        } else {
          document.documentElement.style.removeProperty('--primary');
          document.documentElement.style.removeProperty('--ring');
          document.documentElement.style.removeProperty('--sidebar-primary');
          document.documentElement.style.removeProperty('--sidebar-ring');
        }
      } catch (err) {
        console.error("Failed to inject primary color:", err);
      }
    }

    fetchOrgColor();
  }, [profile?.organization_id]);

  const toggleTheme = () => {
    setThemeState((prev) => (prev === "light" ? "dark" : "light"));
  };

  const setTheme = (newTheme: Theme) => {
    setThemeState(newTheme);
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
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
