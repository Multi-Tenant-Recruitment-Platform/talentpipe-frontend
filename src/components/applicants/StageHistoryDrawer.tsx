import { Drawer, Grid } from 'antd';
import { StageHistoryPanel } from './StageHistoryPanel';

/**
 * The stage history as a panel over the pipeline board, opened from a board
 * card. The panel loads the history itself, with loading, error and empty
 * states; closing returns to the board exactly as it was.
 */
export function StageHistoryDrawer({
  applicationId,
  candidateName,
  open,
  onClose,
}: Readonly<{
  applicationId: string;
  candidateName?: string;
  open: boolean;
  onClose: () => void;
}>) {
  const screens = Grid.useBreakpoint();
  const title = candidateName ? `Stage history — ${candidateName}` : 'Stage history';
  return (
    <Drawer
      open={open}
      placement="right"
      size={screens.md ? 520 : '100%'}
      onClose={onClose}
      title={title}
      closable={{ 'aria-label': 'Close' }}
    >
      <StageHistoryPanel applicationId={applicationId} />
    </Drawer>
  );
}
