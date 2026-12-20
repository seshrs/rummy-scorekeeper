import React from 'react';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { ThemeProvider as StylesThemeProvider } from '@mui/styles';
import ViewContainer from './views/ViewContainer';
import { store } from './app/store';
import { Provider } from 'react-redux';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import SelectRoomView from './views/SelectRoomView';
import NotFound from './views/NotFound';

const theme = createTheme();

export function App() {
  return (
    <StylesThemeProvider theme={theme}>
      <ThemeProvider theme={theme}>
        <BrowserRouter>
          <Provider store={store}>
            <Routes>
              <Route path="/" element={<SelectRoomView />} />
              <Route path="room/:roomId" element={<ViewContainer />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Provider>
        </BrowserRouter>
      </ThemeProvider>
    </StylesThemeProvider>
  );
}
