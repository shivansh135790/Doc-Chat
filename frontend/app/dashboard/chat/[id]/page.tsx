"use client";

import { useParams } from "next/navigation";
import ChatWindow from "@/components/ChatWindow";

export default function ChatPage() {
  const params = useParams<{ id: string }>();
  const rawId = params?.id;
  const conversationId = typeof rawId === "string" && rawId ? rawId : "new";
  return <ChatWindow conversationId={conversationId} />;
}
