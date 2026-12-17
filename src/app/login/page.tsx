"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/core/auth/AuthProvider";
import { LoginPanel } from "@/components/auth/LoginPanel";

export default function LoginPage() {
  const router = useRouter();
  const { authMode, loading, session } = useAuth();

  useEffect(() => {
    if (authMode === "supabase" && !loading && session) {
      router.replace("/desk");
    }
  }, [authMode, loading, session, router]);

  if (authMode === "supabase" && loading) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-white text-black">
        <Loader2 size={20} className="animate-spin text-accent" />
        <span className="font-mono-tabular text-[11px] text-[#757575]">CHECKING SESSION…</span>
      </div>
    );
  }

  return <LoginPanel showBackLink />;
}
