import React from 'react';
import { useNavigate } from 'react-router-dom';
import IconButton from '@mui/material/IconButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Typography from '@mui/material/Typography';
import ArrowDropDown from '@mui/icons-material/ArrowDropDown';
import MeetingRoom from '@mui/icons-material/MeetingRoom';
import Replay from '@mui/icons-material/Replay';

type Props = {
  title: string;
  /** Provided for the scorekeeper once a game has started. */
  onChangeGame?: () => void;
};

/**
 * The game's name, with a menu beside it to change the game type or restart
 * (scorekeeper) and to change rooms (everyone).
 */
export default function AppBarTitle({ title, onChangeGame }: Props) {
  const navigate = useNavigate();
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);

  return (
    <div style={{ display: 'flex', alignItems: 'center', marginRight: 'auto' }}>
      <Typography variant="h6" component="h1" color="inherit" noWrap>
        {title}
      </Typography>
      <IconButton
        color="inherit"
        size="small"
        aria-label="Game and room menu"
        aria-haspopup="menu"
        aria-expanded={anchor != null}
        onClick={(e) => setAnchor(e.currentTarget)}
      >
        <ArrowDropDown />
      </IconButton>
      <Menu anchorEl={anchor} open={anchor != null} onClose={close}>
        {onChangeGame ? (
          <MenuItem
            onClick={() => {
              close();
              onChangeGame();
            }}
          >
            <ListItemIcon>
              <Replay fontSize="small" />
            </ListItemIcon>
            Change game type / restart…
          </MenuItem>
        ) : null}
        <MenuItem
          onClick={() => {
            close();
            navigate('/');
          }}
        >
          <ListItemIcon>
            <MeetingRoom fontSize="small" />
          </ListItemIcon>
          Change room
        </MenuItem>
      </Menu>
    </div>
  );
}
