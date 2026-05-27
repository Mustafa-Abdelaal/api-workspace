import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/workspace" replace />} />
        <Route path="/login" element={<div className="flex h-screen items-center justify-center text-sm text-muted-foreground">Login — coming soon</div>} />
        <Route path="/register" element={<div className="flex h-screen items-center justify-center text-sm text-muted-foreground">Register — coming soon</div>} />
        <Route path="/workspace" element={<div className="flex h-screen items-center justify-center text-sm text-muted-foreground">Workspace — coming soon</div>} />
        <Route path="*" element={<Navigate to="/workspace" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
