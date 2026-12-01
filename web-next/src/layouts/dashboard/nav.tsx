'use client';

import type { Theme, SxProps, Breakpoint } from '@mui/material/styles';

import { useId, useEffect } from 'react';
import { m, LayoutGroup } from 'motion/react';
import { varAlpha } from 'minimal-shared/utils';

import Box from '@mui/material/Box';
import ListItem from '@mui/material/ListItem';
import { useTheme } from '@mui/material/styles';
import ListItemButton from '@mui/material/ListItemButton';
import Drawer, { drawerClasses } from '@mui/material/Drawer';

import { usePathname } from 'src/routes/hooks';
import { RouterLink } from 'src/routes/components';

import { Logo } from 'src/components/logo';
import { Scrollbar } from 'src/components/scrollbar';

import { WorkspacesPopover } from '../components/workspaces-popover';

import type { NavItem } from '../nav-config-dashboard';

// ----------------------------------------------------------------------

export type NavContentProps = {
  data: NavItem[];
  slots?: {
    topArea?: React.ReactNode;
    bottomArea?: React.ReactNode;
  };
  sx?: SxProps<Theme>;
};

/** Deep gradient sidebar. Remapping the text colour variables recolours every label/icon inside it. */
const vividSidebar = (theme: Theme) => ({
  '--palette-text-primary': '#FFFFFF',
  '--palette-text-secondary': 'rgba(255, 255, 255, 0.74)',
  '--palette-text-disabled': 'rgba(255, 255, 255, 0.5)',
  color: '#FFFFFF',
  backgroundImage: `linear-gradient(185deg, ${theme.vars.palette.primary.dark} 0%, ${theme.vars.palette.secondary.darker} 72%, ${theme.vars.palette.primary.darker} 100%)`,
  boxShadow: `10px 0 44px -14px ${varAlpha(theme.vars.palette.primary.mainChannel, 0.55)}`,
});

export function NavDesktop({
  sx,
  data,
  slots,
  layoutQuery,
}: NavContentProps & { layoutQuery: Breakpoint }) {
  const theme = useTheme();

  return (
    <Box
      sx={{
        pt: 2.5,
        px: 2.5,
        top: 0,
        left: 0,
        height: 1,
        display: 'none',
        position: 'fixed',
        flexDirection: 'column',
        zIndex: 'var(--layout-nav-zIndex)',
        width: 'var(--layout-nav-vertical-width)',
        ...vividSidebar(theme),
        [theme.breakpoints.up(layoutQuery)]: {
          display: 'flex',
        },
        ...sx,
      }}
    >
      <NavContent data={data} slots={slots} />
    </Box>
  );
}

// ----------------------------------------------------------------------

export function NavMobile({
  sx,
  data,
  open,
  slots,
  onClose,
}: NavContentProps & { open: boolean; onClose: () => void }) {
  const theme = useTheme();
  const pathname = usePathname();

  useEffect(() => {
    if (open) {
      onClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      sx={{
        [`& .${drawerClasses.paper}`]: {
          pt: 2.5,
          px: 2.5,
          overflow: 'unset',
          width: 'var(--layout-nav-mobile-width)',
          ...vividSidebar(theme),
          ...sx,
        },
      }}
    >
      <NavContent data={data} slots={slots} />
    </Drawer>
  );
}

// ----------------------------------------------------------------------

export function NavContent({ data, slots, sx }: NavContentProps) {
  const pathname = usePathname();

  const layoutGroup = useId();

  return (
    <>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Logo />
        <Box component="span" sx={{ typography: 'h5', letterSpacing: '-0.02em' }}>
          Divvy
        </Box>
      </Box>

      {slots?.topArea}

      <WorkspacesPopover sx={{ my: 2 }} />

      <Scrollbar fillContent>
        <Box
          component="nav"
          sx={[
            {
              display: 'flex',
              flex: '1 1 auto',
              flexDirection: 'column',
            },
            ...(Array.isArray(sx) ? sx : [sx]),
          ]}
        >
          <LayoutGroup id={layoutGroup}>
          <Box
            component="ul"
            sx={{
              gap: 0.5,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {data.map((item, index) => {
              const isActived = item.path === pathname;

              return (
                <ListItem
                  disableGutters
                  disablePadding
                  key={item.title}
                  component={m.li}
                  initial={{ opacity: 0, x: -18 }}
                  animate={{ opacity: 1, x: 0 }}
                  whileTap={{ scale: 0.97 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 30, delay: 0.05 + index * 0.05 }}
                >
                  <ListItemButton
                    disableGutters
                    component={RouterLink}
                    href={item.path}
                    sx={[
                      (theme) => ({
                        pl: 2,
                        py: 1,
                        gap: 2,
                        pr: 1.5,
                        borderRadius: 0.75,
                        typography: 'body2',
                        fontWeight: 'fontWeightMedium',
                        color: theme.vars.palette.text.secondary,
                        minHeight: 44,
                        position: 'relative',
                        transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), color 200ms',
                        '&:hover': { transform: 'translateX(3px)', color: theme.vars.palette.text.primary },
                        ...(isActived && {
                          fontWeight: 'fontWeightSemiBold',
                          color: '#FFFFFF',
                          '&:hover': { transform: 'translateX(3px)', bgcolor: 'transparent' },
                        }),
                      }),
                    ]}
                  >
                    {isActived && (
                      // Shared-layout highlight: Motion slides this pill (and the side bar) between items.
                      <>
                        <m.span
                          layoutId="nav-active-pill"
                          style={{
                            position: 'absolute',
                            inset: 0,
                            zIndex: 0,
                            borderRadius: 6,
                            backgroundImage: `linear-gradient(90deg, rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0.08))`,
                          }}
                        />
                        <m.span
                          layoutId="nav-active-bar"
                          style={{
                            position: 'absolute',
                            left: -20,
                            top: 8,
                            bottom: 8,
                            width: 4,
                            borderRadius: '0 4px 4px 0',
                            backgroundImage: 'linear-gradient(#FFFFFF, rgba(255,255,255,0.4))', boxShadow: '0 0 14px rgba(255,255,255,0.8)',
                          }}
                        />
                      </>
                    )}
                    <Box component="span" sx={{ width: 24, height: 24, position: 'relative', zIndex: 1 }}>
                      {item.icon}
                    </Box>

                    <Box component="span" sx={{ flexGrow: 1, position: 'relative', zIndex: 1 }}>
                      {item.title}
                    </Box>

                    {item.info && item.info}
                  </ListItemButton>
                </ListItem>
              );
            })}
          </Box>
          </LayoutGroup>
        </Box>
      </Scrollbar>

      {slots?.bottomArea}

    </>
  );
}
