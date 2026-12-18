import { DownOutlined } from '@ant-design/icons';
import { Dropdown } from 'antd';
import type { BoardColumn } from '../../api/types';
import { Button } from '../ui/Button';

/**
 * "Move to ▾": every stage in pipeline order, the current one disabled in its
 * place (so the arrow keys skip it). The keyboard way to move a candidate —
 * Tab to it, Enter opens, arrows choose, Enter moves — shared by the board's
 * cards, the stage list's rows and its bulk bar.
 */
export function MoveMenu({
  stages,
  currentStageId,
  onSelect,
  ariaLabel,
  disabled = false,
  look = 'link',
}: Readonly<{
  stages: BoardColumn[];
  /** Disabled in the list. Absent for a mixed selection that is all on one stage anyway. */
  currentStageId?: string | null;
  onSelect: (stageId: string) => void;
  ariaLabel: string;
  disabled?: boolean;
  /** `link` is the quiet text control on a board card; `button` sits with other buttons. */
  look?: 'link' | 'button';
}>) {
  return (
    <Dropdown
      trigger={['click']}
      autoFocus
      disabled={disabled}
      menu={{
        items: stages.map((stage) =>
          stage.id === currentStageId
            ? { key: stage.id, label: `${stage.name} (current stage)`, disabled: true }
            : { key: stage.id, label: stage.name },
        ),
        onClick: ({ key }) => onSelect(key),
      }}
    >
      {look === 'button' ? (
        <Button size="sm" aria-label={ariaLabel} disabled={disabled}>
          Move to
          <DownOutlined aria-hidden className="text-[10px]" />
        </Button>
      ) : (
        <button
          type="button"
          aria-label={ariaLabel}
          className="inline-flex cursor-pointer items-center gap-1 rounded-sm border-0 bg-transparent px-1.5 py-0.5 text-caption font-medium text-primary-700 hover:bg-primary-50 disabled:cursor-not-allowed disabled:text-slate-400"
          disabled={disabled}
        >
          Move to
          <DownOutlined aria-hidden className="text-[10px]" />
        </button>
      )}
    </Dropdown>
  );
}
