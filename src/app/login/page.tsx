import type { Metadata } from "next";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Giriş · SKT Kontrol" };

export default function LoginPage() {
  return <LoginForm />;
}
