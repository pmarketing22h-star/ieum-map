/**
 * Map SQL 014-R2 club RPC / CHECK errors → Korean user-facing copy + HTTP status.
 * Do not reimplement business rules — only surface RPC codes.
 */

export type ClubErrorMapped = {
  code: string;
  message: string;
  status: number;
};

const KO: Record<string, { message: string; status: number }> = {
  club_not_authenticated: {
    message: "로그인이 필요해요.",
    status: 401,
  },
  club_auth_invalid: {
    message: "로그인이 만료되었거나 유효하지 않습니다. 다시 로그인해 주세요.",
    status: 401,
  },
  club_onboarding_required: {
    message: "온보딩을 먼저 마쳐 주세요. 닉네임과 관심사를 설정한 뒤 이용할 수 있어요.",
    status: 403,
  },
  club_create_cap_3: {
    message: "만들 수 있는 활성 클럽은 최대 3개예요.",
    status: 409,
  },
  club_join_cap_10: {
    message: "가입할 수 있는 활성 클럽은 최대 10개예요.",
    status: 409,
  },
  club_tags_required: {
    message: "관심사를 1~3개 선택해 주세요.",
    status: 400,
  },
  club_tags_1_to_3: {
    message: "관심사는 1~3개여야 해요.",
    status: 400,
  },
  club_invalid_interest_tags: {
    message: "선택할 수 없는 관심사가 포함되어 있어요.",
    status: 400,
  },
  club_cover_must_be_one_of_tags: {
    message: "커버 관심사는 선택한 태그 중 하나여야 해요.",
    status: 400,
  },
  club_not_found: {
    message: "클럽을 찾을 수 없어요.",
    status: 404,
  },
  club_not_active: {
    message: "종료되었거나 이용할 수 없는 클럽이에요.",
    status: 409,
  },
  club_already_ended: {
    message: "이미 종료된 클럽이에요.",
    status: 409,
  },
  club_not_open_mode: {
    message: "바로 가입할 수 없는 클럽이에요. 가입 신청을 이용해 주세요.",
    status: 409,
  },
  club_not_approval_mode: {
    message: "가입 신청이 필요 없는 오픈 클럽이에요. 바로 가입해 주세요.",
    status: 409,
  },
  club_full: {
    message: "정원에 도달했어요. 잠시 후 다시 시도해 주세요.",
    status: 409,
  },
  club_already_member: {
    message: "이미 이 클럽의 멤버예요.",
    status: 409,
  },
  club_join_request_reject_cooldown_24h: {
    message: "거절된 뒤 24시간 동안은 다시 신청할 수 없어요.",
    status: 429,
  },
  club_join_request_user_pending_cap_10: {
    message: "대기 중인 가입 신청은 최대 10개까지예요.",
    status: 429,
  },
  club_join_request_club_pending_cap_50: {
    message: "이 클럽의 대기 신청이 가득 찼어요. 잠시 후 다시 시도해 주세요.",
    status: 429,
  },
  club_join_request_rate_20_per_24h: {
    message: "24시간 동안 가입 신청은 최대 20회까지예요.",
    status: 429,
  },
  club_join_request_pending: {
    message: "이미 대기 중인 가입 신청이 있어요.",
    status: 409,
  },
  club_approve_required: {
    message: "승인 여부를 알려 주세요.",
    status: 400,
  },
  club_join_request_not_found: {
    message: "가입 신청을 찾을 수 없어요.",
    status: 404,
  },
  club_join_request_club_mismatch: {
    message: "가입 신청 정보가 맞지 않아요. 다시 확인해 주세요.",
    status: 409,
  },
  club_join_request_not_pending: {
    message: "이미 처리되었거나 대기 중이 아닌 신청이에요.",
    status: 409,
  },
  club_join_request_not_owner: {
    message: "본인 신청만 취소할 수 있어요.",
    status: 403,
  },
  club_host_admin_required: {
    message: "호스트 또는 관리자만 할 수 있어요.",
    status: 403,
  },
  club_host_required: {
    message: "호스트만 할 수 있어요.",
    status: 403,
  },
  club_approvee_gone: {
    message: "신청자의 프로필을 찾을 수 없어요.",
    status: 404,
  },
  club_approvee_onboarding_required: {
    message: "신청자가 온보딩을 마치지 않아 승인할 수 없어요.",
    status: 409,
  },
  club_not_member: {
    message: "이 클럽의 멤버가 아니에요.",
    status: 403,
  },
  club_host_must_delegate_or_end: {
    message: "호스트는 먼저 다른 멤버에게 위임하거나 클럽을 종료해야 나갈 수 있어요.",
    status: 403,
  },
  club_kick_user_required: {
    message: "내보낼 멤버를 지정해 주세요.",
    status: 400,
  },
  club_cannot_kick_self: {
    message: "자기 자신은 내보낼 수 없어요. 나가기를 이용해 주세요.",
    status: 400,
  },
  club_target_not_member: {
    message: "대상이 이 클럽의 멤버가 아니에요.",
    status: 404,
  },
  club_cannot_kick_host: {
    message: "호스트는 내보낼 수 없어요.",
    status: 403,
  },
  club_admin_kick_requires_host: {
    message: "관리자는 호스트만 내보낼 수 있어요.",
    status: 403,
  },
  club_delegate_target_required: {
    message: "위임할 멤버를 지정해 주세요.",
    status: 400,
  },
  club_delegate_same_user: {
    message: "자기 자신에게는 위임할 수 없어요.",
    status: 400,
  },
  club_delegate_target_not_member: {
    message: "위임 대상이 이 클럽의 멤버가 아니에요.",
    status: 404,
  },
  club_make_admin_required: {
    message: "관리자 지정 여부를 알려 주세요.",
    status: 400,
  },
  club_admin_user_required: {
    message: "관리자로 지정할 멤버를 선택해 주세요.",
    status: 400,
  },
  club_host_is_not_admin_slot: {
    message: "호스트는 관리자 슬롯과 달라요.",
    status: 400,
  },
  club_cannot_change_host_via_admin: {
    message: "호스트 역할은 관리자 설정으로 바꿀 수 없어요. 위임을 이용해 주세요.",
    status: 400,
  },
  club_admins_max_2: {
    message: "관리자는 최대 2명까지예요.",
    status: 409,
  },
  club_interest_tags_max_3: {
    message: "관심사는 최대 3개까지예요.",
    status: 400,
  },
  club_host_row_mismatch: {
    message: "호스트 정보가 맞지 않아요. 잠시 후 다시 시도해 주세요.",
    status: 409,
  },
  club_schema_missing: {
    message:
      "클럽 API가 아직 준비되지 않았어요. Preview에 SQL 014-R2 / 015가 적용됐는지 확인해 주세요.",
    status: 503,
  },
  club_chat_club_required: {
    message: "클럽을 지정해 주세요.",
    status: 400,
  },
  club_chat_blank: {
    message: "메시지를 입력해 주세요.",
    status: 400,
  },
  club_chat_too_long: {
    message: "메시지는 160자까지 보낼 수 있어요.",
    status: 400,
  },
  club_chat_read_only: {
    message: "종료된 클럽에서는 채팅을 보낼 수 없어요. 기록만 볼 수 있어요.",
    status: 403,
  },
  club_chat_rate_burst: {
    message: "채팅이 너무 빨라요. 잠시만 기다려 주세요.",
    status: 429,
  },
  club_chat_rate_user_burst: {
    message: "채팅이 너무 빨라요. 잠시만 기다려 주세요.",
    status: 429,
  },
  club_chat_rate_dup: {
    message: "같은 메시지를 너무 빠르게 보냈어요. 잠시 후 다시 시도해 주세요.",
    status: 429,
  },
  club_chat_rate_repeat: {
    message: "같은 말을 너무 자주 보내고 있어요. 조금 쉬었다가 보내 주세요.",
    status: 429,
  },
};

const CODE_RE = /\b(club_[a-z0-9_]+)\b/i;

const CHECK_HINTS: Array<{ needle: RegExp; code: string }> = [
  { needle: /clubs_name_len|name_len/i, code: "club_name_invalid" },
  { needle: /clubs_intro_len|intro_len/i, code: "club_intro_invalid" },
  { needle: /clubs_capacity|capacity_choices/i, code: "club_capacity_invalid" },
  { needle: /clubs_join_mode/i, code: "club_join_mode_invalid" },
  { needle: /clubs_region_sido/i, code: "club_region_invalid" },
  { needle: /clubs_region_sigungu/i, code: "club_region_sigungu_invalid" },
  {
    needle: /club_join_requests_message_len|message_len/i,
    code: "club_join_message_invalid",
  },
];

const EXTRA_KO: Record<string, { message: string; status: number }> = {
  club_name_invalid: {
    message:
      "클럽 이름은 2~40자, 한글·영문·숫자·공백·밑줄만 사용할 수 있어요.",
    status: 400,
  },
  club_intro_invalid: {
    message: "소개는 1~280자로 적어 주세요.",
    status: 400,
  },
  club_capacity_invalid: {
    message: "정원은 10, 20, 30, 50 중 하나여야 해요.",
    status: 400,
  },
  club_join_mode_invalid: {
    message: "가입 방식은 바로 가입(open) 또는 승인(approval)이어야 해요.",
    status: 400,
  },
  club_region_invalid: {
    message: "지역(시·도)을 다시 선택해 주세요.",
    status: 400,
  },
  club_region_sigungu_invalid: {
    message: "시·군·구 형식이 올바르지 않아요.",
    status: 400,
  },
  club_join_message_invalid: {
    message: "가입 신청 메시지는 120자까지예요.",
    status: 400,
  },
};

function extractClubCode(blob: string): string | null {
  const m = CODE_RE.exec(blob);
  return m ? m[1]!.toLowerCase() : null;
}

function looksLikeMissingSchema(blob: string): boolean {
  return (
    /could not find the function|schema cache|does not exist|pgrst202|42p01/i.test(
      blob,
    ) && /club/i.test(blob)
  );
}

/**
 * Normalize PostgREST / supabase-js error shapes into a stable club_* code.
 */
export function extractClubErrorCode(error: unknown): string | null {
  if (!error) return null;
  if (typeof error === "string") {
    return extractClubCode(error);
  }
  if (typeof error !== "object") return null;
  const e = error as {
    message?: unknown;
    code?: unknown;
    details?: unknown;
    hint?: unknown;
  };
  const blob = [e.message, e.details, e.hint, e.code]
    .map((v) => (v == null ? "" : String(v)))
    .join(" ");
  const fromText = extractClubCode(blob);
  if (fromText) return fromText;
  for (const hint of CHECK_HINTS) {
    if (hint.needle.test(blob)) return hint.code;
  }
  if (looksLikeMissingSchema(blob)) return "club_schema_missing";
  return null;
}

export function mapClubError(
  error: unknown,
  fallbackMessage = "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.",
): ClubErrorMapped {
  const code = extractClubErrorCode(error);
  if (code) {
    const known = KO[code] ?? EXTRA_KO[code];
    if (known) {
      return { code, message: known.message, status: known.status };
    }
  }

  const raw =
    error && typeof error === "object" && "message" in error
      ? String((error as { message: unknown }).message ?? "")
      : error instanceof Error
        ? error.message
        : String(error ?? "");

  if (looksLikeMissingSchema(raw)) {
    const known = KO.club_schema_missing!;
    return {
      code: "club_schema_missing",
      message: known.message,
      status: known.status,
    };
  }

  return {
    code: code ?? "club_unknown",
    message: fallbackMessage,
    status: 500,
  };
}

/** Exported for smoke tests — known SQL codes must map. */
export function mapClubErrorCode(code: string): ClubErrorMapped {
  const key = code.trim().toLowerCase();
  const known = KO[key] ?? EXTRA_KO[key];
  if (known) {
    return { code: key, message: known.message, status: known.status };
  }
  return {
    code: key || "club_unknown",
    message: "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.",
    status: 500,
  };
}

export function clubErrorJson(mapped: ClubErrorMapped) {
  return { error: mapped.message, code: mapped.code };
}
