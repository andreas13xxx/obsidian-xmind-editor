import { FuzzySuggestModal } from 'obsidian';
import type { App, FuzzyMatch, TFile } from 'obsidian';
import { t } from '../i18n';
import { hrefKind, topicLink, vaultLink } from '../obsidian/deps';
import type { Sheet } from '../obsidian/deps';
import { walkTopics } from './topics';

export type LinkChoice =
  | { kind: 'file'; file: TFile }
  | { kind: 'topic'; id: string; title: string }
  | { kind: 'url'; url: string }
  | { kind: 'remove' };

/** Fuzzy picker over vault files and the topics of the current sheet; a typed web address becomes an item. */
export class LinkPicker extends FuzzySuggestModal<LinkChoice> {
  constructor(
    app: App,
    private readonly sheet: Sheet,
    private readonly currentHref: string | undefined,
    private readonly onChoose: (href: string | undefined) => void,
  ) {
    super(app);
    this.setPlaceholder(t('link.placeholder'));
  }

  getItems(): LinkChoice[] {
    const items: LinkChoice[] = [];
    if (this.currentHref) items.push({ kind: 'remove' });
    walkTopics(this.sheet, (id, title) => items.push({ kind: 'topic', id, title: title || t('link.untitled') }));
    for (const file of this.app.vault.getFiles()) items.push({ kind: 'file', file });
    return items;
  }

  getItemText(item: LinkChoice): string {
    switch (item.kind) {
      case 'file':
        return item.file.path;
      case 'topic':
        return t('link.topic', { title: item.title });
      case 'url':
        return t('link.web', { url: item.url });
      case 'remove':
        return t('link.remove');
    }
  }

  override getSuggestions(query: string): FuzzyMatch<LinkChoice>[] {
    const q = query.trim();
    const base = super.getSuggestions(query);
    if (/^(https?:\/\/|mailto:)\S+$/i.test(q)) {
      return [{ item: { kind: 'url', url: q }, match: { score: 0, matches: [] } }, ...base];
    }
    return base;
  }

  onChooseItem(item: LinkChoice): void {
    switch (item.kind) {
      case 'file':
        this.onChoose(vaultLink(this.app.vault.getName(), item.file.path));
        break;
      case 'topic':
        this.onChoose(topicLink(item.id));
        break;
      case 'url':
        this.onChoose(item.url);
        break;
      case 'remove':
        this.onChoose(undefined);
        break;
    }
  }
}

export { hrefKind };
