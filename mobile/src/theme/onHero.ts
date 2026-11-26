import { createContext, useContext } from "react";

/**
 * True inside a hero (deep green) surface. Text, money and metrics read it
 * to switch to the on-hero colours, as the web CSS does with .zc-card--hero.
 */
export const OnHeroContext = createContext(false);
export const useOnHero = () => useContext(OnHeroContext);
