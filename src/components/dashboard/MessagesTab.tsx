import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2, Megaphone, Package, Radio, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import AnnouncementFeed from "@/components/announcements/AnnouncementFeed";
import { DIRECT_PREFIX, previewOf } from "@/components/messages/chatPreview";
import DirectChat from "@/components/messages/DirectChat";
import { useDirectContacts } from "@/hooks/useDirectContacts";
import MessengerLayout, { type ChatCategory } from "@/components/messages/MessengerLayout";
import { useAccessibleProducts } from "@/hooks/useAccessibleProducts";
import { useAnnouncementsForProducts } from "@/hooks/useAnnouncements";
import { useStickToBottom } from "@/hooks/useStickToBottom";
import { useLanguage } from "@/contexts/LanguageContext";
import { marketplaceText } from "@/lib/marketplaceText";
import { useSimpleAuth } from "@/contexts/SimpleAuthContext";

interface Props {
  onBrowseCourses?: () => void;
  onMobileChatOpenChange?: (open: boolean) => void;
}

/**
 * Buyer's messenger: purchased products are read-only channels and the sellers are personal
 * chats on the left; the open chat fills the right pane. Support has its own header button.
 */
const MessagesTab = ({ onBrowseCourses, onMobileChatOpenChange }: Props) => {
  const { t, language } = useLanguage();
  const { user } = useSimpleAuth();
  const { accessiblePurchases, productIds, isLoading: productsLoading } = useAccessibleProducts();
  const { data: announcements = [], isLoading: announcementsLoading } = useAnnouncementsForProducts(productIds);
  const { data: sellers = [] } = useDirectContacts("buyer", !!user);
  // "Чат" on a storefront lands here with ?chat=<seller>, so that conversation opens first.
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedChat = searchParams.get("chat");
  const requestedPeer = requestedChat && requestedChat !== "support" ? requestedChat : null;
  const [selectedId, setSelectedId] = useState<string | null>(requestedPeer ? `${DIRECT_PREFIX}${requestedPeer}` : null);
  // «Написать» on a storefront: the greeting waits in the input, the buyer sends it.
  const [greetPeer] = useState(() => (searchParams.has("hello") ? requestedPeer : null));
  const bodyRef = useRef<HTMLDivElement>(null);

  // Channels with the freshest post first, so the list opens on what's new.
  const channels = useMemo(() => {
    const latest = new Map<string, { at: number; text: string }>();
    for (const a of announcements) {
      const at = new Date(a.created_at).getTime();
      const seen = latest.get(a.product_id);
      if (!seen || at > seen.at) latest.set(a.product_id, { at, text: previewOf(a.content_html) });
    }
    const titles = new Map<string, string>();
    for (const p of accessiblePurchases) {
      if (p.product && !titles.has(p.product_id)) titles.set(p.product_id, p.product.title);
    }
    return [...titles.entries()]
      .map(([id, title]) => ({ id, title, ...(latest.get(id) ?? { at: 0, text: "" }) }))
      .sort((a, b) => b.at - a.at);
  }, [accessiblePurchases, announcements]);

  const loading = productsLoading || (productIds.length > 0 && announcementsLoading);

  const categories: ChatCategory[] = useMemo(
    () => [
      {
        key: "channels",
        label: t("messagesChannels"),
        icon: Megaphone,
        items: channels.map((c) => ({
          id: c.id,
          title: c.title,
          subtitle: c.text || t("announcementsChannelEmpty"),
          timestamp: c.at || undefined,
          icon: Package,
        })),
        emptyText: t("announcementsNoProducts"),
      },
      {
        key: "direct",
        label: t("messagesDirect"),
        icon: UserRound,
        items: [...sellers]
          .sort((a, b) => (b.last_message_at ?? "").localeCompare(a.last_message_at ?? "") || (a.name || "").localeCompare(b.name || ""))
          .map((seller) => ({
            id: `${DIRECT_PREFIX}${seller.peer_id}`,
            title: seller.name,
            subtitle: seller.last_message_preview || t("messagesSeller"),
            timestamp: seller.last_message_at ? new Date(seller.last_message_at).getTime() : undefined,
            unread: seller.unread,
            avatarUrl: seller.avatar_url,
          })),
        emptyText: t("messagesNoDirect"),
      },
    ],
    [channels, t, sellers],
  );

  // The requested chat is opened once; the link parameter is then dropped.
  useEffect(() => {
    if (!requestedPeer || !sellers.some((c) => c.peer_id === requestedPeer)) return;
    setSelectedId(`${DIRECT_PREFIX}${requestedPeer}`);
    const next = new URLSearchParams(searchParams);
    next.delete("chat");
    next.delete("hello");
    setSearchParams(next, { replace: true });
  }, [requestedPeer, sellers, searchParams, setSearchParams]);

  // Open the freshest channel by default.
  useEffect(() => {
    if (loading) return;
    if (requestedPeer && !sellers.some((c) => c.peer_id === requestedPeer)) return;
    const stillThere =
      channels.some((c) => c.id === selectedId) ||
      sellers.some((c) => `${DIRECT_PREFIX}${c.peer_id}` === selectedId);
    if (!stillThere) setSelectedId(channels[0]?.id ?? null);
  }, [channels, sellers, loading, selectedId, requestedPeer]);

  const directPeer = selectedId?.startsWith(DIRECT_PREFIX) ? selectedId.slice(DIRECT_PREFIX.length) : null;
  const openSeller = directPeer ? sellers.find((c) => c.peer_id === directPeer) : undefined;
  // A personal chat has no channel feed; it brings its own composer.
  const isPersonal = !!directPeer;
  const channelPosts = useMemo(
    () => (isPersonal ? [] : announcements.filter((a) => a.product_id === selectedId)),
    [announcements, selectedId, isPersonal],
  );

  const openChannel = channels.find((c) => c.id === selectedId);

  useStickToBottom(!loading && !isPersonal, isPersonal ? null : selectedId, channelPosts.length, bodyRef);

  const header = directPeer ? (
    <div className="flex min-w-0 items-center gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-xs font-semibold text-muted-foreground">
        {openSeller?.avatar_url ? (
          <img src={openSeller.avatar_url} alt="" className="h-full w-full object-cover" />
        ) : (
          (openSeller?.name ?? "•").charAt(0).toUpperCase()
        )}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-foreground">{openSeller?.name}</span>
        <span className="block truncate text-xs text-muted-foreground">{t("messagesSeller")}</span>
      </span>
    </div>
  ) : (
    // The chip list already names the channel, so the bar just states the product in full.
    <div className="flex min-w-0 items-center gap-2.5">
      <Package className="h-5 w-5 shrink-0 text-primary" strokeWidth={1.75} />
      <span className="min-w-0 break-words text-sm font-semibold leading-tight text-foreground">
        {openChannel?.title}
      </span>
    </div>
  );

  const body = () => {
    if (loading) {
      return (
        <div className="flex h-full items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      );
    }
    if (directPeer) {
      return <DirectChat key={directPeer} side="buyer" peerId={directPeer}
        initialText={directPeer === greetPeer ? marketplaceText(language).hello : undefined} />;
    }
    if (channels.length === 0) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Megaphone className="h-6 w-6" strokeWidth={1.75} />
          </span>
          <p className="max-w-sm text-sm text-muted-foreground">{t("announcementsNoProducts")}</p>
          {onBrowseCourses && <Button onClick={onBrowseCourses}>{t("browseCourses")}</Button>}
        </div>
      );
    }
    return (
      <AnnouncementFeed
        announcements={channelPosts}
        emptyText={t("announcementsChannelEmpty")}
        className="min-h-full rounded-none bg-transparent p-3 sm:p-4"
        emptyClassName="min-h-full rounded-none bg-transparent"
      />
    );
  };

  return (
    <MessengerLayout
      categories={categories}
      selectedId={selectedId}
      onSelect={(id) => {
        setSelectedId(id);
        if (!requestedPeer) return;
        const next = new URLSearchParams(searchParams);
        next.delete("chat");
        setSearchParams(next, { replace: true });
      }}
      openDirectChat={Boolean(requestedPeer)}
      header={header}
      loading={loading}
      bodyRef={bodyRef}
      onMobileChatOpenChange={onMobileChatOpenChange}
      footer={
        // A channel only the author writes in: say so, or the empty bottom reads as a bug.
        isPersonal || loading || channels.length === 0 ? undefined : (
          <p className="flex items-center justify-center gap-2 py-2 text-center text-xs text-muted-foreground">
            <Radio className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            {t("messagesChannelReadOnly")}
          </p>
        )
      }
    >
      {body()}
    </MessengerLayout>
  );
};

export default MessagesTab;
