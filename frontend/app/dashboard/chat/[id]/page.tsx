"use client";

import { useParams } from "next/navigation";
import ChatWindow from "@/components/ChatWindow";

export default function ChatPage() {
  const params = useParams<{ id: string }>();
  return <ChatWindow conversationId={params.id} />;
}
