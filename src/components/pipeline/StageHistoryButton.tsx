import { HistoryOutlined } from '@ant-design/icons';
import { Tooltip } from 'antd';
import type { BoardCard } from '../../api/types';
import { Button } from '../ui/Button';

/** Opens the stage history panel for this candidate, without leaving the board. */
export function StageHistoryButton({
  card,
  onHistory,
}: Readonly<{ card: BoardCard; onHistory: (card: BoardCard) => void }>) {
  return (
    <Tooltip title="Stage history">
      <Button
        size="sm"
        variant="ghost"
        icon={<HistoryOutlined aria-hidden />}
        aria-label={`View stage history for ${card.candidateName}`}
        onClick={() => onHistory(card)}
      >
        {null}
      </Button>
    </Tooltip>
  );
}
