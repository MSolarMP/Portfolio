import type { Metadata } from "next";
import { Suspense } from "react";
import { ContentSkeleton } from "@/components/admin/content-skeleton";
import { PageHeader } from "@/components/admin/page-header";
import { listMediaOptions } from "@/modules/media";
import { getCvDownload, getCvFile, getSettings } from "@/modules/settings";
import { CvForm } from "./cv-form";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsAdmin() {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader
        eyebrow="System"
        title="Settings"
        description="Site-wide details that appear on every page."
      />
      <Suspense fallback={<ContentSkeleton label="Loading settings…" />}>
        <Form />
        <Cv />
      </Suspense>
    </div>
  );
}

async function Form() {
  const [s, media] = await Promise.all([getSettings(), listMediaOptions()]);
  return (
    <SettingsForm
      media={media}
      initial={{
        openToWork: s.openToWork,
        roleType: s.roleType ?? "",
        portraitId: s.portraitId ?? "",
        githubUrl: s.githubUrl ?? "",
        sourceUrl: s.sourceUrl ?? "",
        linkedinUrl: s.linkedinUrl ?? "",
        contactEmail: s.contactEmail ?? "",
        phone: s.phone ?? "",
      }}
    />
  );
}

async function Cv() {
  const [current, download] = await Promise.all([getCvFile(), getCvDownload()]);
  return <CvForm current={current} url={download?.url ?? null} />;
}
