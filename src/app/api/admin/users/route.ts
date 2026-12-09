import { requireAdmin } from "@/lib/supabase/admin";
import { errorResponse, HttpError } from "@/lib/supabase/server";
import type { StaffMember, UserRole } from "@/lib/types";

const BANNED_FOR = "876000h"; // ~100 yıl: hesabı devre dışı bırakır

function isRole(v: unknown): v is UserRole {
  return v === "admin" || v === "staff";
}

/** GET /api/admin/users — çalışan listesi */
export async function GET(request: Request) {
  try {
    const { admin } = await requireAdmin(request);
    const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
    if (error) throw new HttpError(500, "Kullanıcılar okunamadı.");
    const ids = data.users.map((u) => u.id);
    const { data: profiles } = await admin.from("profiles").select("id, full_name, role, approved").in("id", ids);
    const byId = new Map((profiles ?? []).map((p) => [p.id as string, p]));
    const { data: openReqs } = await admin
      .from("password_reset_requests")
      .select("user_id")
      .is("resolved_at", null);
    const requested = new Set((openReqs ?? []).map((r) => r.user_id as string));

    const list: StaffMember[] = data.users
      .map((u) => {
        const p = byId.get(u.id);
        const bannedUntil = (u as { banned_until?: string | null }).banned_until ?? null;
        return {
          id: u.id,
          email: u.email ?? "",
          full_name: (p?.full_name as string | null) ?? null,
          role: (p?.role as UserRole) ?? "staff",
          disabled: Boolean(bannedUntil && new Date(bannedUntil) > new Date()),
          approved: Boolean(p?.approved),
          reset_requested: requested.has(u.id),
          last_sign_in_at: u.last_sign_in_at ?? null,
          created_at: u.created_at,
        };
      })
      .sort((a, b) => (a.role === b.role ? a.email.localeCompare(b.email) : a.role === "admin" ? -1 : 1));
    return Response.json(list);
  } catch (err) {
    return errorResponse(err);
  }
}

/** POST /api/admin/users — yeni çalışan { email, password, full_name, role } */
export async function POST(request: Request) {
  try {
    const { admin } = await requireAdmin(request);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const fullName = typeof body.full_name === "string" ? body.full_name.trim().slice(0, 80) : "";
    const role: UserRole = isRole(body.role) ? body.role : "staff";

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Geçerli bir e-posta girin.");
    if (password.length < 8) throw new HttpError(400, "Şifre en az 8 karakter olmalı.");

    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: fullName ? { full_name: fullName } : {},
    });
    if (error || !data.user) {
      const msg = error?.message ?? "";
      throw new HttpError(
        400,
        /already|exists|registered/i.test(msg) ? "Bu e-postayla bir hesap zaten var." : "Hesap açılamadı: " + msg,
      );
    }
    // Profil satırı veritabanı tetikleyicisiyle "staff" olarak oluşur; rol/ad güncellenir
    // Yöneticinin açtığı hesap doğrudan onaylıdır
    const { error: pErr } = await admin
      .from("profiles")
      .upsert({ id: data.user.id, role, full_name: fullName || email.split("@")[0], email, approved: true });
    if (pErr) throw new HttpError(500, "Hesap açıldı ama rol kaydedilemedi.");
    return Response.json({ id: data.user.id }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}

/**
 * PATCH /api/admin/users — { id, role?, disabled?, password?, full_name? }
 * Yönetici kendi hesabını devre dışı bırakamaz ve kendi yetkisini düşüremez.
 */
export async function PATCH(request: Request) {
  try {
    const { admin, user } = await requireAdmin(request);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) throw new HttpError(400, "Kullanıcı belirtilmedi.");
    const self = id === user.id;

    if (body.disabled !== undefined) {
      if (self) throw new HttpError(400, "Kendi hesabınızı devre dışı bırakamazsınız.");
      const { error } = await admin.auth.admin.updateUserById(id, {
        ban_duration: body.disabled ? BANNED_FOR : "none",
      });
      if (error) throw new HttpError(500, "Hesap durumu değiştirilemedi.");
    }

    if (typeof body.password === "string") {
      if (body.password.length < 8) throw new HttpError(400, "Şifre en az 8 karakter olmalı.");
      const { error } = await admin.auth.admin.updateUserById(id, { password: body.password });
      if (error) throw new HttpError(500, "Şifre değiştirilemedi.");
      await admin
        .from("password_reset_requests")
        .update({ resolved_at: new Date().toISOString(), resolved_by: user.id })
        .eq("user_id", id)
        .is("resolved_at", null);
    }

    const profilePatch: Record<string, unknown> = {};
    if (body.role !== undefined) {
      if (!isRole(body.role)) throw new HttpError(400, "Geçersiz rol.");
      if (self && body.role !== "admin") throw new HttpError(400, "Kendi yönetici yetkinizi kaldıramazsınız.");
      profilePatch.role = body.role;
    }
    if (typeof body.full_name === "string") profilePatch.full_name = body.full_name.trim().slice(0, 80) || null;
    if (Object.keys(profilePatch).length) {
      const { error } = await admin.from("profiles").update(profilePatch).eq("id", id);
      if (error) throw new HttpError(500, "Profil güncellenemedi.");
    }
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}

/** DELETE /api/admin/users — { id } : onay bekleyen bir kaydı reddet (hesabı sil) */
export async function DELETE(request: Request) {
  try {
    const { admin, user } = await requireAdmin(request);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) throw new HttpError(400, "Kullanıcı belirtilmedi.");
    if (id === user.id) throw new HttpError(400, "Kendi hesabınızı silemezsiniz.");
    const { data: prof } = await admin.from("profiles").select("approved").eq("id", id).maybeSingle();
    if (prof?.approved) {
      throw new HttpError(400, "Onaylı hesaplar silinmez; bunun yerine hesabı kapatın (kayıtlarda adı kalır).");
    }
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new HttpError(500, "Hesap silinemedi.");
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
