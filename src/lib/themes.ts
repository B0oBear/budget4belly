export type Mode = "light" | "dark";
export type Theme = { id: string; name: string };

/** The colour themes, the default first. Their colours are in styles.css, under the same ids. */
export const THEMES: Record<Mode, Theme[]> = {
  light: [
    { id: "belly-cream", name: "Belly Cream" },
    { id: "strawberry-milk", name: "Strawberry Milk" },
    { id: "satsuma", name: "Satsuma" },
    { id: "lemon-curd", name: "Lemon Curd" },
    { id: "matcha-latte", name: "Matcha Latte" },
    { id: "mint-choc", name: "Mint Choc" },
    { id: "sea-salt", name: "Sea Salt" },
    { id: "blueberry-yoghurt", name: "Blueberry Yoghurt" },
    { id: "parma-violet", name: "Parma Violet" },
    { id: "oat-milk", name: "Oat Milk" },
    { id: "clean-plate", name: "Clean Plate" },
  ],
  dark: [
    { id: "belly-maroon", name: "Belly Maroon" },
    { id: "cherry-cola", name: "Cherry Cola" },
    { id: "dark-chocolate", name: "Dark Chocolate" },
    { id: "burnt-toast", name: "Burnt Toast" },
    { id: "avocado", name: "Avocado" },
    { id: "after-dinner-mint", name: "After-Dinner Mint" },
    { id: "squid-ink", name: "Squid Ink" },
    { id: "midnight-snack", name: "Midnight Snack" },
    { id: "blackberry", name: "Blackberry" },
    { id: "cast-iron", name: "Cast Iron" },
    { id: "liquorice", name: "Liquorice" },
  ],
};

/** Runs before first paint, so saved colours don't flash the default ones. The keys are the ones ThemeToggle and ThemePicker save. */
export const themeScript = `try{var d=document.documentElement.dataset,s=localStorage,t=s.getItem("theme"),l=s.getItem("theme-light"),k=s.getItem("theme-dark");if(t==="light"||t==="dark")d.theme=t;if(l)d.light=l;if(k)d.dark=k}catch(e){}`;
