import { Lilita_One, Plus_Jakarta_Sans } from "next/font/google";

const jakartaSans = Plus_Jakarta_Sans({
  display: "swap",
  subsets: ["latin"],
  variable: "--font-jakarta-sans",
  weight: ["500", "600", "700", "800"],
});

const lilitaOne = Lilita_One({
  display: "swap",
  subsets: ["latin"],
  variable: "--font-lilita-one",
  weight: "400",
});

export const fontVariables = `${jakartaSans.variable} ${lilitaOne.variable}`;
