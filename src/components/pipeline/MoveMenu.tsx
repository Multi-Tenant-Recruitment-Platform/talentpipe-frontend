import { DownOutlined } from '@ant-design/icons';
import { Dropdown } from 'antd';
import type { BoardColumn } from '../../api/types';
import { Button } from '../ui/Button';

/**
 * "Move to ▾": every stage in pipeline order, the current one disabled in its
 * place (so the arrow keys skip it). The keyboard way to move a candidate —
 * Tab to it, Enter opens, arrows choose, Enter moves — shared by the board's
 * cards and the stage list's rows.
 */
export function MoveMenu({
  stages,
  currentStageId,
  onSelect,
  id,
  ariaLabel,
  disabled = false,
  look = 'link',
}: Readonly<{
  stages: BoardColumn[];
  /** Disabled in the list. */
  currentStageId: string | null;
  onSelect: (stageId: string) => void;
  /** Where focus returns after a dialog a choice opened (see `moveTriggerId`). */
  id?: string;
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
            : { key: stage.id, label: stage.type === 'ONBOARD' ? `${stage.name} (marks as hired)` : stage.name },
        ),
        onClick: ({ key, domEvent }) => {
          // A choice may open a dialog, which takes focus at once: without this,
          // the same press of Enter would go on to press the dialog's button.
          domEvent.preventDefault();
          onSelect(key);
        },
      }}
    >
      {look === 'button' ? (
        <Button id={id} size="sm" aria-label={ariaLabel} disabled={disabled}>
          Move to
          <DownOutlined aria-hidden className="text-[10px]" />
        </Button>
      ) : (
        <button
          type="button"
          id={id}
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
