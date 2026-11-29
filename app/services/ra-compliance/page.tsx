import type { Metadata } from "next";
import { getContent } from "@/lib/get-content";
import { RaComplianceDetail } from "./ra-compliance-detail";

export async function generateMetadata(): Promise<Metadata> {
  const service = (await getContent()).services.raCompliance;
  return {
    title: service.seoTitle,
    description: service.seoDescription,
  };
}

export default async function Page() {
  const content = await getContent();
  return <RaComplianceDetail content={content} />;
}
