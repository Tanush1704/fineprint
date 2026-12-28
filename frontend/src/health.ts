export async function checkHealth(request = fetch): Promise<boolean> {
  try {
    const response = await request('/health')
    return response.ok && (await response.json())?.status === 'ok'
  } catch {
    return false
  }
}
