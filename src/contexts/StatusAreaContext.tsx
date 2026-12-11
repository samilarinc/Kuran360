import React, { createContext, useContext, useEffect } from 'react';

type SetStatusAreaColor = (color: string | null) => void;

const StatusAreaContext = createContext<SetStatusAreaColor | null>(null);

/** Lets the screen's header recolor the status bar strip that ScreenWrapper draws above it. */
export const StatusAreaProvider: React.FC<{ setColor: SetStatusAreaColor; children: React.ReactNode }> = ({ setColor, children }) => (
    <StatusAreaContext.Provider value={setColor}>{children}</StatusAreaContext.Provider>
);

/** While mounted with a color, the status bar strip uses it instead of the theme's header color. */
export const useStatusAreaColor = (color: string | undefined) => {
    const setColor = useContext(StatusAreaContext);
    useEffect(() => {
        if (!setColor || !color) return;
        setColor(color);
        return () => setColor(null);
    }, [setColor, color]);
};
