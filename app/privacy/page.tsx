import type { Metadata } from "next";
import { getContent } from "@/lib/get-content";
import { LEGAL_DOCS } from "../legal/legal-docs";
import { LegalPage } from "../legal/legal-pages";

export const metadata: Metadata = {
  title: "Privacy Policy | Trading Monks",
  description: LEGAL_DOCS.privacy.intro,
};

export default async function Page() {
  return <LegalPage content={await getContent()} doc="privacy" />;
}
