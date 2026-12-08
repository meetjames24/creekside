"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Cloud,
  CheckCircle2,
  AlertCircle,
  HardDrive,
  ExternalLink,
  Loader2,
  ShieldCheck,
} from "lucide-react";

function StorageSettingsContent() {
  const searchParams = useSearchParams();
  const connectedParam = searchParams.get("connected");
  const errorParam = searchParams.get("error");

  const [provider, setProvider] = useState<
    "cloudflare_r2" | "backblaze_b2" | "aws_s3" | "s3_compatible"
  >("cloudflare_r2");
  const [endpoint, setEndpoint] = useState("");
  const [region, setRegion] = useState("auto");
  const [bucket, setBucket] = useState("");
  const [accessKeyId, setAccessKeyId] = useState("");
  const [secretAccessKey, setSecretAccessKey] = useState("");

  const [testingS3, setTestingS3] = useState(false);
  const [s3Result, setS3Result] = useState<{ ok: boolean; message: string } | null>(null);

  const [testingDrive, setTestingDrive] = useState(false);
  const [driveResult, setDriveResult] = useState<{ ok: boolean; message: string } | null>(
    null
  );

  const handleTestS3 = async (e: React.FormEvent) => {
    e.preventDefault();
    setTestingS3(true);
    setS3Result(null);
    try {
      const res = await fetch("/api/storage/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "s3",
          provider,
          endpoint,
          region,
          bucket,
          accessKeyId,
          secretAccessKey,
        }),
      });
      setS3Result(await res.json());
    } catch {
      setS3Result({ ok: false, message: "Network error while testing bucket." });
    } finally {
      setTestingS3(false);
    }
  };

  const handleTestDrive = async () => {
    setTestingDrive(true);
    setDriveResult(null);
    try {
      const res = await fetch("/api/storage/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "google_drive" }),
      });
      setDriveResult(await res.json());
    } catch {
      setDriveResult({ ok: false, message: "Network error testing Google Drive." });
    } finally {
      setTestingDrive(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#0e0f12] text-[#f4f5f7]">
      <header className="border-b border-[#222631] bg-[#12141a]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a2e39] bg-[#191c24] px-3 py-1.5 text-xs font-medium text-[#c5cada] hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Studio
            </Link>
            <h1 className="text-sm font-semibold text-white">
              Storage Destinations
            </h1>
          </div>
          <Link
            href="/recover"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a2e39] bg-[#191c24] px-3 py-1.5 text-xs font-medium text-[#c5cada] hover:text-white"
          >
            <HardDrive className="h-3.5 w-3.5 text-emerald-400" />
            Local OPFS Recovery
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-5xl space-y-6 px-6 py-10">
        {connectedParam === "google_drive" && (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            Google Drive connected! Guests will now upload full-quality recordings
            directly into your Google Drive without needing a Google account.
          </div>
        )}

        {errorParam && (
          <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-xs text-amber-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
            {errorParam}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Google Drive Card */}
          <section className="flex flex-col justify-between rounded-2xl border border-[#262a35] bg-[#16181d] p-6">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-300">
                    <Cloud className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-white">Google Drive</h2>
                    <p className="text-[11px] text-[#8b92a5]">
                      Direct Browser Resumable Upload API
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-medium text-emerald-300">
                  $0 Extra Quota
                </span>
              </div>

              <p className="mt-4 text-xs leading-relaxed text-[#9ca3b5]">
                Authorize once as the Host using the narrow{" "}
                <code className="rounded bg-[#0e0f12] px-1.5 py-0.5 text-[11px] text-white">
                  drive.file
                </code>{" "}
                scope. The app creates an episode folder and issues CORS-enabled
                Resumable Upload URIs so every guest uploads directly to your Drive
                without signing in and with zero video bytes touching Vercel.
              </p>

              <div className="mt-4 rounded-xl border border-[#232732] bg-[#111318] p-3.5 text-[11px] text-[#9ca3b5]">
                <p className="font-semibold text-white">Vercel Env Vars Required:</p>
                <p className="mt-1 font-mono text-[10px] text-[#b4bac9]">
                  GOOGLE_CLIENT_ID
                  <br />
                  GOOGLE_CLIENT_SECRET
                  <br />
                  GOOGLE_REDIRECT_URI=https://your-app.vercel.app/api/storage/google-drive/callback
                </p>
              </div>

              {driveResult && (
                <div
                  className={`mt-4 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                    driveResult.ok
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                      : "border-red-500/40 bg-red-500/10 text-red-200"
                  }`}
                >
                  {driveResult.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{driveResult.message}</span>
                </div>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <a
                href="/api/storage/google-drive/auth"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black transition hover:bg-zinc-200"
              >
                Connect Google Drive
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <button
                type="button"
                onClick={handleTestDrive}
                disabled={testingDrive}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#2a2e39] bg-[#1c2029] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#252a36] disabled:opacity-50"
              >
                {testingDrive && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Test Connection
              </button>
            </div>
          </section>

          {/* S3-Compatible (R2, B2, S3, Wasabi, MinIO) Card */}
          <section className="rounded-2xl border border-[#262a35] bg-[#16181d] p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300">
                  <HardDrive className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    S3-Compatible Object Storage
                  </h2>
                  <p className="text-[11px] text-[#8b92a5]">
                    Cloudflare R2 • Backblaze B2 • AWS S3 • MinIO / NAS
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-medium text-amber-300">
                Parallel Multipart
              </span>
            </div>

            <form onSubmit={handleTestS3} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] text-[#9ca3b5]">
                    Provider Preset
                  </label>
                  <select
                    value={provider}
                    onChange={(e) =>
                      setProvider(
                        e.target.value as
                          | "cloudflare_r2"
                          | "backblaze_b2"
                          | "aws_s3"
                          | "s3_compatible"
                      )
                    }
                    className="w-full rounded-lg border border-[#2a2e39] bg-[#0e0f12] px-3 py-2 text-xs text-white"
                  >
                    <option value="cloudflare_r2">Cloudflare R2 ($0 egress)</option>
                    <option value="backblaze_b2">Backblaze B2 ($6/TB)</option>
                    <option value="aws_s3">AWS S3</option>
                    <option value="s3_compatible">MinIO / NAS / Wasabi</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#9ca3b5]">Region</label>
                  <input
                    type="text"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    placeholder="auto"
                    className="w-full rounded-lg border border-[#2a2e39] bg-[#0e0f12] px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-[#9ca3b5]">
                  Endpoint URL (required for R2, B2, MinIO, Wasabi)
                </label>
                <input
                  type="text"
                  value={endpoint}
                  onChange={(e) => setEndpoint(e.target.value)}
                  placeholder="https://<accountid>.r2.cloudflarestorage.com"
                  className="w-full rounded-lg border border-[#2a2e39] bg-[#0e0f12] px-3 py-2 text-xs text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-[#9ca3b5]">
                  Bucket Name
                </label>
                <input
                  type="text"
                  required
                  value={bucket}
                  onChange={(e) => setBucket(e.target.value)}
                  placeholder="podcast-studio-raw"
                  className="w-full rounded-lg border border-[#2a2e39] bg-[#0e0f12] px-3 py-2 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] text-[#9ca3b5]">
                    Access Key ID
                  </label>
                  <input
                    type="text"
                    required
                    value={accessKeyId}
                    onChange={(e) => setAccessKeyId(e.target.value)}
                    className="w-full rounded-lg border border-[#2a2e39] bg-[#0e0f12] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#9ca3b5]">
                    Secret Access Key
                  </label>
                  <input
                    type="password"
                    required
                    value={secretAccessKey}
                    onChange={(e) => setSecretAccessKey(e.target.value)}
                    className="w-full rounded-lg border border-[#2a2e39] bg-[#0e0f12] px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              {s3Result && (
                <div
                  className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                    s3Result.ok
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                      : "border-red-500/40 bg-red-500/10 text-red-200"
                  }`}
                >
                  {s3Result.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{s3Result.message}</span>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <span className="inline-flex items-center gap-1 text-[11px] text-[#8b92a5]">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  Set in Vercel Env Vars for production
                </span>
                <button
                  type="submit"
                  disabled={testingS3}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-red-500 px-4 py-2 text-xs font-semibold text-white hover:bg-red-600 disabled:opacity-50"
                >
                  {testingS3 && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Test Bucket Access
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}

export default function StorageSettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#0e0f12] text-xs text-[#8b92a5]">
          Loading storage settings...
        </div>
      }
    >
      <StorageSettingsContent />
    </Suspense>
  );
}
