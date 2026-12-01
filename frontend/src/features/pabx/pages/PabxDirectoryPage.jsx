import React from 'react';
import { AppShell } from '../../shell';
import PabxDirectory from '../PabxDirectory';

export default function PabxDirectoryPage() {
  return (
    <AppShell sidebar={<></>}>
      <PabxDirectory />
    </AppShell>
  );
}
