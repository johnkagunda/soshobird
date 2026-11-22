import React from 'react'
import { Stack } from 'expo-router'

export default function ProtectedLayout() {
  // No global auth redirect here — unauthenticated users can browse the feed
  // and play games. Auth is enforced per-action (like, comment, post) and on
  // screens that are inherently personal (new post, notifications, own profile).
  return (
    <Stack>
      <Stack.Screen
        name='(tabs)'
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name='new'
        options={{
          title: 'New Post',
          presentation: 'modal',
          animation: 'slide_from_bottom',
          headerShown: false,
        }}
      />
    </Stack>
  )
}
