import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useMySportsbooks } from "@/hooks/useMySportsbooks";
import { booksLabel, SPORTSBOOKS } from "@/utils/betting/sportsbooks";

/** Limits every odds tool to the books the user has accounts at. */
export function SportsbookFilter() {
  const { books, setBooks } = useMySportsbooks();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-10" aria-label={`Sportsbooks: ${booksLabel(books)}`}>
          {booksLabel(books)} <ChevronDown className="ml-2 h-4 w-4 opacity-60" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel>Books you can bet at</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {SPORTSBOOKS.map(book => (
          <DropdownMenuCheckboxItem
            key={book.id}
            checked={books.includes(book.id)}
            onSelect={e => e.preventDefault()}
            onCheckedChange={on => setBooks(on ? [...books, book.id] : books.filter(id => id !== book.id))}
          >
            {book.name}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={books.length === 0} onSelect={() => setBooks([])}>Show all</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
