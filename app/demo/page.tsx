import type { Metadata } from "next";
import DemoExperience from "@/components/demo/DemoExperience";

export const metadata: Metadata = {
  title: "Interactive demo",
  description: "Walk through DocuMind with a sample handbook: upload, ask, check the source, follow up, and ask a whole workspace.",
};

/** Public, scripted demo: no sign-in, no uploads, no AI requests. */
export default function DemoPage() {
  return <DemoExperience />;
}
