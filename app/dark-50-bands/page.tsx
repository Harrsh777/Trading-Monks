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

export async function generateMetadata(): Promise<Metadata> {
  const { dark50 } = await getContent();
  return { title: dark50.seoTitle, description: dark50.seoDescription };
}

export default async function Page() {
  const { contact, dark50 } = await getContent();
  return (
    <Dark50Bands
      content={dark50}
      registration={contact.registration}
      fontClassName={`${serif.variable} ${sans.variable} ${mono.variable}`}
    />
  );
}
