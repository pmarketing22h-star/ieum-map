export type RoomCategory =
  | "K-POP / 아이돌"
  | "패션 / 디자인"
  | "음악 / 영화"
  | "스포츠"
  | "일상 / 취미"
  | "자유 주제";

export interface Room {
  id: string;
  name: string;
  topic: string;
  category: RoomCategory;
  intro: string;
  lat: number;
  lng: number;
  createdAt: string;
  createdByNickname: string;
  /** Mock occupant count until Supabase presence lands */
  occupantCount: number;
}

export interface RoomRepository {
  listRooms(): Promise<Room[]>;
  getRoom(id: string): Promise<Room | null>;
}
