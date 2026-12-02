import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { StreamView } from "@/components/stream-view";
import { SITE } from "@/config/site";

export const metadata: Metadata = { title: `Stream · ${SITE.brand.name}` };

export default async function StreamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,12}$/.test(id)) notFound();
  return (
    <div id="top">
      <Header />
      <main className="mx-auto max-w-[1000px] px-4 py-8 pb-16 sm:px-6">
        <StreamView id={BigInt(id)} />
      </main>
      <Footer />
    </div>
  );
}
