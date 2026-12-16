import { createClient } from "npm:@supabase/supabase-js@2.120.1";
import webpush from "npm:web-push@3.6.7";

type PushReminder = {
  id: string;
  user_id: string;
  title: string;
  body: string;
  local_time: string;
  timezone: string;
  weekdays: number[];
};

type PushSubscriptionRow = {
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

function localMinute(
  reminder: PushReminder,
  now: Date,
): { time: string; weekday: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: reminder.timezone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  const weekdays: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const weekday = weekdays[values.weekday];
  if (weekday === undefined || !values.hour || !values.minute) {
    throw new Error(`Could not resolve local time for ${reminder.timezone}`);
  }
  return { time: `${values.hour}:${values.minute}`, weekday };
}

function statusCode(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("statusCode" in error)) {
    return undefined;
  }
  const value = error.statusCode;
  return typeof value === "number" ? value : undefined;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown push delivery error";
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  const expectedSecret = Deno.env.get("PUSH_CRON_SECRET");
  const providedSecret = request.headers.get("x-cron-secret") ?? "";
  if (!expectedSecret || !constantTimeEqual(providedSecret, expectedSecret)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY");
  const vapidSubject = Deno.env.get("VAPID_SUBJECT");
  if (
    !supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey ||
    !vapidSubject
  ) {
    console.error("Missing one or more notification sender secrets.");
    return Response.json({
      error: "Notification sender is not fully configured.",
    }, { status: 500 });
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const now = new Date();
  const scheduledFor = new Date(Math.floor(now.getTime() / 60_000) * 60_000)
    .toISOString();
  const { data: reminders, error: remindersError } = await admin
    .from("push_reminders")
    .select("id,user_id,title,body,local_time,timezone,weekdays")
    .eq("enabled", true);

  if (remindersError) {
    console.error("Unable to query due reminders:", remindersError.message);
    return Response.json({ error: "Unable to query scheduled reminders." }, {
      status: 500,
    });
  }

  let delivered = 0;
  let skipped = 0;
  let failed = 0;
  let duplicate = 0;

  for (const reminder of (reminders ?? []) as PushReminder[]) {
    let local;
    try {
      local = localMinute(reminder, now);
    } catch (error) {
      console.error(
        `Invalid timezone for reminder ${reminder.id}:`,
        messageOf(error),
      );
      failed += 1;
      continue;
    }
    if (
      local.time !== reminder.local_time.slice(0, 5) ||
      !reminder.weekdays.includes(local.weekday)
    ) continue;

    const { data: delivery, error: claimError } = await admin
      .from("notification_deliveries")
      .insert({
        reminder_id: reminder.id,
        user_id: reminder.user_id,
        scheduled_for: scheduledFor,
        status: "sending",
      })
      .select("id")
      .maybeSingle();

    if (claimError?.code === "23505") {
      duplicate += 1;
      continue;
    }
    if (claimError || !delivery) {
      console.error(
        `Unable to claim reminder ${reminder.id}:`,
        claimError?.message ?? "No delivery row returned",
      );
      failed += 1;
      continue;
    }

    const { data: subscriptions, error: subscriptionsError } = await admin
      .from("notification_subscriptions")
      .select("user_id,endpoint,p256dh,auth")
      .eq("user_id", reminder.user_id);

    if (subscriptionsError) {
      console.error(
        `Unable to load subscriptions for ${reminder.user_id}:`,
        subscriptionsError.message,
      );
      const { error: recordError } = await admin.from("notification_deliveries")
        .update({
          status: "failed",
          error_message: subscriptionsError.message.slice(0, 500),
        }).eq("id", delivery.id);
      if (recordError) {
        console.error(
          `Unable to record subscription lookup failure for ${reminder.id}:`,
          recordError.message,
        );
      }
      failed += 1;
      continue;
    }
    if (!subscriptions?.length) {
      const { error: recordError } = await admin.from("notification_deliveries")
        .update({
          status: "skipped",
          error_message: "No active push subscriptions.",
        }).eq("id", delivery.id);
      if (recordError) {
        console.error(
          `Unable to record skipped delivery for ${reminder.id}:`,
          recordError.message,
        );
      }
      skipped += 1;
      continue;
    }

    let sentCount = 0;
    const deliveryErrors: string[] = [];
    for (const subscription of subscriptions as PushSubscriptionRow[]) {
      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          JSON.stringify({
            title: reminder.title,
            body: reminder.body,
            url: "/",
            tag: `muse:${reminder.id}`,
          }),
          { TTL: 60 * 60 },
        );
        sentCount += 1;
      } catch (error) {
        const code = statusCode(error);
        const message = messageOf(error);
        deliveryErrors.push(message);
        if (code === 404 || code === 410) {
          const { error: deleteError } = await admin
            .from("notification_subscriptions")
            .delete()
            .eq("user_id", subscription.user_id)
            .eq("endpoint", subscription.endpoint);
          if (deleteError) {
            console.error(
              "Unable to remove expired push subscription:",
              deleteError.message,
            );
          }
        } else {
          console.error(`Push delivery failed for ${reminder.id}:`, message);
        }
      }
    }

    const deliveryStatus = sentCount ? "sent" : "failed";
    const { error: updateError } = await admin
      .from("notification_deliveries")
      .update({
        status: deliveryStatus,
        sent_count: sentCount,
        error_message: deliveryErrors.join("; ").slice(0, 500),
      })
      .eq("id", delivery.id);
    if (updateError) {
      console.error(
        `Unable to record delivery result for ${reminder.id}:`,
        updateError.message,
      );
      failed += 1;
    } else if (sentCount) {
      delivered += 1;
    } else {
      failed += 1;
    }
  }

  return Response.json({ delivered, skipped, failed, duplicate });
});
