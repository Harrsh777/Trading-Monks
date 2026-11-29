import type { Metadata } from "next";
import { Fraunces, Inter, JetBrains_Mono } from "next/font/google";
import { getContent } from "@/lib/get-content";
import { Dark50Bands } from "./dark-50-bands";

const serif = Fraunces({
  subsets: ["latin"],
  weight: "variable",
  style: ["normal", "italic"],
  axes: ["opsz"],
  variable: "--d50-font-serif",
});
const sans = Inter({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--d50-font-sans" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--d50-font-mono" });

export const metadata: Metadata = {
  title: "Dark 50 Band — Trading Monks",
  description:
    "Dark 50 Band by Trading Monks: a rules-based trend algorithm that waits for price to return to the band, confirms, and acts with risk defined first.",
};

export default async function Page() {
  const { contact } = await getContent();
  return (
    <Dark50Bands
      registration={contact.registration}
      fontClassName={`${serif.variable} ${sans.variable} ${mono.variable}`}
    />
  );
}
