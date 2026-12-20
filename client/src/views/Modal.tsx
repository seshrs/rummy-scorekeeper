import React from 'react';

import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import Button from '@mui/material/Button';

import Cmd from '../utils/Cmd';

const noop = () => {};

export default function Modal() {
  const [shown, setShown] = React.useState(false);
  const [modalProps, setModalProps] = React.useState<ModalPropsType>({
    title: '',
    description: '',
    cancelText: 'Cancel',
    okText: 'OK',
    onOk: noop,
  });

  const onClose = () => setShown(false);
  const onOk = () => {
    setShown(false);
    modalProps.onOk();
  };

  React.useEffect(() => {
    const modalOpenHandler = (props: ModalPropsType) => {
      setModalProps(props);
      setShown(true);
    };
    Cmd.on('modal:open', modalOpenHandler);
    return () => {
      Cmd.off('modal:open', modalOpenHandler);
    };
  }, []);

  return (
    <Dialog
      open={shown}
      onClose={onClose}
      aria-labelledby="alert-dialog-title"
      aria-describedby="alert-dialog-description"
    >
      <DialogTitle id="alert-dialog-title">{modalProps.title}</DialogTitle>
      <DialogContent>
        <DialogContentText id="alert-dialog-description">
          {modalProps.description}
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="primary">
          {modalProps.cancelText}
        </Button>
        <Button onClick={onOk} color="secondary">
          {modalProps.okText}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
