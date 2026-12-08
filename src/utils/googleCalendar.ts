export interface GoogleCalendarSummary {
  id: string;
  summary: string;
  primary?: boolean;
  accessRole?: string;
  backgroundColor?: string;
}

export interface GoogleCalendarEventItem {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  status?: string;
  start?: {
    dateTime?: string;
    date?: string;
  };
  end?: {
    dateTime?: string;
    date?: string;
  };
  extendedProperties?: {
    private?: Record<string, string>;
  };
}

export interface CalendarEventDraft {
  summary: string;
  description?: string;
  location?: string;
  startIso: string;
  endIso: string;
  repairCode?: string;
}

export async function listUserCalendars(
  accessToken: string
): Promise<GoogleCalendarSummary[]> {
  const res = await fetch(
    'https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Không tải được danh sách Google Calendar (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { items?: GoogleCalendarSummary[] };
  return data.items || [];
}

export async function listCalendarEvents(
  accessToken: string,
  calendarId = 'primary',
  daysAhead = 30
): Promise<GoogleCalendarEventItem[]> {
  const now = new Date();
  const timeMin = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const timeMax = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000).toISOString();

  const params = new URLSearchParams({
    singleEvents: 'true',
    orderBy: 'startTime',
    timeMin,
    timeMax,
    maxResults: '40',
  });

  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
    calendarId
  )}/events?${params.toString()}`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Không tải được sự kiện Google Calendar (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { items?: GoogleCalendarEventItem[] };
  return data.items || [];
}

export async function createCalendarEvent(
  accessToken: string,
  calendarId: string,
  draft: CalendarEventDraft
): Promise<GoogleCalendarEventItem> {
  const body: Record<string, unknown> = {
    summary: draft.summary.trim(),
    description: draft.description?.trim() || undefined,
    location: draft.location?.trim() || undefined,
    start: {
      dateTime: new Date(draft.startIso).toISOString(),
    },
    end: {
      dateTime: new Date(draft.endIso).toISOString(),
    },
  };
  if (draft.repairCode) {
    body.extendedProperties = {
      private: {
        erpRepairCode: draft.repairCode,
      },
    };
  }

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
      calendarId
    )}/events`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Tạo lịch hẹn Google Calendar thất bại (${res.status}): ${errText}`);
  }
  return (await res.json()) as GoogleCalendarEventItem;
}

export async function updateCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  draft: CalendarEventDraft
): Promise<GoogleCalendarEventItem> {
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
      calendarId
    )}/events/${encodeURIComponent(eventId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: draft.summary.trim(),
        description: draft.description?.trim() || '',
        location: draft.location?.trim() || '',
        start: { dateTime: new Date(draft.startIso).toISOString() },
        end: { dateTime: new Date(draft.endIso).toISOString() },
      }),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Cập nhật sự kiện Calendar thất bại (${res.status}): ${errText}`);
  }
  return (await res.json()) as GoogleCalendarEventItem;
}

export async function deleteCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string
): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
      calendarId
    )}/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Xoá sự kiện Calendar thất bại (${res.status}): ${errText}`);
  }
}
