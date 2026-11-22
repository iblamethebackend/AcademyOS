'use client';

import * as TabsPrimitive from '@radix-ui/react-tabs';
import type {ComponentProps} from 'react';

// Adapted from Watermelon Platform Tabs. See vendor/landing-ui-LICENSE.txt.
export function Tabs({orientation='horizontal',...props}:ComponentProps<typeof TabsPrimitive.Root>){
 return <TabsPrimitive.Root {...props} data-slot="tabs" orientation={orientation}/>;
}

export function TabsList(props:ComponentProps<typeof TabsPrimitive.List>){
 return <TabsPrimitive.List {...props} data-slot="tabs-list"/>;
}

export function TabsTrigger(props:ComponentProps<typeof TabsPrimitive.Trigger>){
 return <TabsPrimitive.Trigger {...props} data-slot="tabs-trigger"/>;
}

export function TabsContent(props:ComponentProps<typeof TabsPrimitive.Content>){
 return <TabsPrimitive.Content {...props} data-slot="tabs-content"/>;
}
