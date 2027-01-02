import { useSimpleAuth } from "@/contexts/SimpleAuthContext";
import { useDirectContacts } from "@/hooks/useDirectContacts";

/** Unread personal messages on the "Messages" menu icon; goes out once the chats are opened. */
const MessagesUnreadBadge = () => {
  const { status, profileType } = useSimpleAuth();
  const side = profileType === "creator" || profileType === "school" ? "creator" : "buyer";
  const { data: contacts = [] } = useDirectContacts(side, status === "authenticated" && !!profileType, 60_000);
  const unread = contacts.reduce((sum, contact) => sum + contact.unread, 0);
  if (!unread) return null;
  return (
    <span
      data-testid="messages-unread"
      className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground"
    >
      {unread > 9 ? "9+" : unread}
    </span>
  );
};

export default MessagesUnreadBadge;
