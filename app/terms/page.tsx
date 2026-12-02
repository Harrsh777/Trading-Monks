import type { Metadata } from "next";
import { getContent } from "@/lib/get-content";
import { LEGAL_DOCS } from "../legal/legal-docs";
import { LegalPage } from "../legal/legal-pages";

export const metadata: Metadata = {
  title: "Terms & Conditions | Trading Monks",
  description: LEGAL_DOCS.terms.intro,
};

export default async function Page() {
  return <LegalPage content={await getContent()} doc="terms" />;
}
