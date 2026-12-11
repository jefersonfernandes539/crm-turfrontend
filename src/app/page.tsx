"use client";

import { routes } from "@/utils/constants/routes/routes";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { DEMO_MODE } from "@/utils/demo";

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    router.push(DEMO_MODE ? "/demo" : routes.public.auth.login);
  }, [router]);
  return <div />;
}
