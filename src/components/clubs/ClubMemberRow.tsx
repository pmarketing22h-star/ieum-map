"use client";

import { useEffect, useId, useRef, useState } from "react";
import { PixelAvatar } from "@/components/avatar/PixelAvatar";
import { clubRoleLabel } from "@/lib/clubs/labels";
import type { ClubMemberRole, ClubMemberView } from "@/lib/clubs/types";

export type ClubMemberAction =
  | "kick"
  | "make_admin"
  | "unset_admin"
  | "delegate";

interface ClubMemberRowProps {
  member: ClubMemberView;
  viewerRole: ClubMemberRole | string | null;
  viewerUserId: string | null;
  clubActive: boolean;
  onAction: (action: ClubMemberAction, member: ClubMemberView) => void;
}

/**
 * Phase 8.4 — roster row with pixel avatar + role menu (UI gate only).
 */
export function ClubMemberRow({
  member,
  viewerRole,
  viewerUserId,
  clubActive,
  onAction,
}: ClubMemberRowProps) {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLLIElement>(null);
  const isSelf = Boolean(viewerUserId && viewerUserId === member.user_id);
  const isHostViewer = viewerRole === "host";
  const isAdminViewer = viewerRole === "admin";
  const targetRole = member.role;

  const actions: { id: ClubMemberAction; label: string; danger?: boolean }[] =
    [];
  if (clubActive && !isSelf) {
    if (isHostViewer) {
      if (targetRole === "member") {
        actions.push({ id: "make_admin", label: "관리자로 지정" });
      }
      if (targetRole === "admin") {
        actions.push({ id: "unset_admin", label: "관리자 해제" });
      }
      if (targetRole === "member" || targetRole === "admin") {
        actions.push({ id: "delegate", label: "호스트 위임" });
        actions.push({ id: "kick", label: "내보내기", danger: true });
      }
    } else if (isAdminViewer && targetRole === "member") {
      actions.push({ id: "kick", label: "내보내기", danger: true });
    }
  }

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <li
      ref={rootRef}
      className="ieum-club-member"
      data-role={member.role}
      data-self={isSelf ? "1" : "0"}
    >
      <div className="ieum-club-member__avatar">
        <PixelAvatar
          config={member.avatar}
          size="sm"
          title={member.nickname}
        />
      </div>
      <div className="ieum-club-member__meta">
        <p className="ieum-club-member__nick">
          {member.nickname}
          {isSelf ? <span className="ieum-club-member__you"> · 나</span> : null}
        </p>
        <p className="ieum-club-member__role">{clubRoleLabel(member.role)}</p>
      </div>
      {actions.length > 0 ? (
        <div className="ieum-club-member__menu-wrap">
          <button
            type="button"
            className="ieum-club-member__menu-btn"
            aria-haspopup="menu"
            aria-expanded={open}
            aria-controls={menuId}
            onClick={() => setOpen((v) => !v)}
          >
            관리
          </button>
          {open ? (
            <ul
              id={menuId}
              className="ieum-club-member__menu"
              role="menu"
            >
              {actions.map((action) => (
                <li key={action.id} role="none">
                  <button
                    type="button"
                    role="menuitem"
                    className={
                      action.danger
                        ? "ieum-club-member__menu-item ieum-club-member__menu-item--danger"
                        : "ieum-club-member__menu-item"
                    }
                    onClick={() => {
                      setOpen(false);
                      onAction(action.id, member);
                    }}
                  >
                    {action.label}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
