import { useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { UnifiedGame } from "@/hooks/useGames";
import MatchCard from "./MatchCard";

/** A long list of games that scrolls with the page and only draws the ones on screen. */
export const VirtualizedMatchList = ({ games }: { games: UnifiedGame[] }) => {
  const navigate = useNavigate();
  const listRef = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  useLayoutEffect(() => setTop(listRef.current?.offsetTop ?? 0), []);

  const list = useWindowVirtualizer({
    count: games.length,
    estimateSize: () => 280,
    overscan: 5,
    scrollMargin: top,
    getItemKey: i => games[i].id,
  });

  return (
    <div ref={listRef} className="relative" style={{ height: list.getTotalSize() }}>
      {list.getVirtualItems().map(item => (
        <div
          key={item.key}
          ref={list.measureElement}
          data-index={item.index}
          className="absolute left-0 top-0 w-full cursor-pointer pb-3"
          onClick={() => navigate(`/game/${games[item.index].id}`)}
          style={{ transform: `translateY(${item.start - top}px)` }}
        >
          <MatchCard game={games[item.index]} />
        </div>
      ))}
    </div>
  );
};

export default VirtualizedMatchList;
