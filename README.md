# Paseo Island UI

**English** · [简体中文](README.zh-CN.md) · [Features](#features) · [Quick start](#quick-start) · [Agent messages](#agent-messages) · [Data and permissions](#data-and-permissions)

Paseo Island UI is a community plugin for [Paseo Desktop](https://paseo.sh/). It separates the workspace list, chat and tools into distinct panels. You can check subscription limits and reference another Agent without leaving the conversation.

![Dark theme concept showing a workspace list, a chat with the Agent picker open, two usage rings and a file panel](assets/paseo-island-ui.png)

*Design concept with sample data. The installed interface follows your Paseo version, theme and window size.*

Island follows Paseo’s interface language, font choices and text sizes. The interface and plugin description support English, Arabic, Brazilian Portuguese, French, Japanese, Korean, Russian, Simplified Chinese and Spanish.

## Features

| Feature | What you can do |
| --- | --- |
| [Island layout](#quick-start) | Keep workspaces, chat and tools in separate rounded panels. Collapse the workspace list to give chat more room. |
| [Themes and colors](#using-the-workspace) | Follow the system theme or choose light or dark mode. Customize the window and each panel separately. |
| [Navigation](#using-the-workspace) | Return to your workspace with Home, open Search from the left rail or create a workspace above the list. |
| [Usage rings](#using-the-workspace) | Track the first pinned quota for each account. Hover for all quotas and reset times, or click to open Usage. |
| [File and Agent picker](#agent-messages) | Type `@` to find files and Agents in one list. Combine project, workspace and Agent names to narrow the results. |
| [Agent references](#agent-messages) | Give the current Agent a precise reference to a teammate for status checks or delegation. |
| [Sender bubbles](#agent-messages) | See the provider icon, Agent, workspace and project. Click the header to expand the message to the full chat width. |
| [Automatic titles](#automatic-titles) | Name new Agents after their first turn using the host's metadata model. Enabled by default and may use additional quota. |
| [Quote selected text](#agent-messages) | Select text and click **Add to chat** to attach a removable quote. |

## Quick start

**Requirements** · Paseo 0.22.1 or later, Git on the host, and plugins enabled under **Settings → Plugins**. Tested with Paseo Desktop 0.22.1 on Windows. macOS and Linux desktop layouts are unverified.

> [!IMPORTANT]
> **Automatic Agent titles are on by default for the host.** After a new Agent's first successful turn, Island sends excerpts to the model selected for metadata generation. This can use additional quota. To opt out, turn off **Settings → [your host] → Workspaces → Metadata generation → Generate Agent titles** before starting a new conversation. [See exactly what is sent](#automatic-titles).

1. In **Settings → Plugins**, paste the following into **Plugin source** and choose **Install plugin**.

   ```text
   git:NIU-001-LIU/paseo-island-ui
   ```

2. Review the plugin and approve it in Desktop if prompted.
3. Open **Settings → Appearance → Theme** and select **Island Frosted Glass** in **System**, **Light** or **Dark** mode. Home and Search should appear at the top of the left rail.

<details>
<summary>Install from the command line instead</summary>

Run these commands on the host running Paseo. The second command should report `running`.

```sh
paseo plugin add git:NIU-001-LIU/paseo-island-ui
paseo plugin ls island-paseo
```

The GitHub repository is `paseo-island-ui`. The [plugin manifest](paseo-plugin.json) keeps the existing runtime ID `island-paseo`. Use that ID for CLI commands and keep the default ID when installing.

</details>

## Using the workspace

| Task | Where to find it |
| --- | --- |
| Get back to work | Select **Home** to return from Settings or reopen the recent workspace. **Search** sits directly below it. |
| Make more room for chat | Collapse the workspace list beside **New workspace**. Use the expand icon below Search to bring it back. |
| Adjust the theme | Open **Settings → Plugins** and choose **Island Colors** in the plugin settings. Set separate light and dark colors for the window, sidebar, chat and right panel. |
| Check a subscription | Hover over a ring above Settings to see the account's quotas and reset times. Click to open Paseo's Usage dialog. |

Each ring shows the remaining percentage for the first pinned quota in that account. Without a pin, it follows Paseo's first quota. A dashed ring means the percentage is unavailable. History loading, scrolling and work steps follow Paseo's native behavior.

## Agent messages

Suppose you are working in **Atlas** and want a second Agent to review a change.

1. In an existing Agent's composer, type `@atlas review`. Files appear first, followed by Agents grouped by the current workspace, the rest of the current project and other projects.
2. Choose **Code review** from the list. Check **Atlas › Search filters › Code review** on the attachment. Duplicate names include a short ID.
3. Add `Please ask this Agent to check the date filter for timezone bugs.` and send. For a status check, you could ask `@Code review Is the last review complete?` instead.

**Your message stays in the current chat.** Selecting an Agent on the same host attaches its name, full Agent ID, server ID, workspace and project. Your current Agent uses the request and its available tools to decide whether to check status or contact that Agent. Typing a name alone adds no identity.

You can reference several Agents in one message. For example, select **Coding** and **Review** from the `@` list as you write `Please have @Coding fix the filter and @Review check the change.` Each card holds a separate Agent ID. Click × on a card to remove its mention, or delete the mention to remove its card. Other references and draft text stay in place.

Incoming Agent messages show the provider icon, Agent name, workspace, project, send icon and chevron. Click the header to expand the Markdown message to the full chat width. Click again to collapse.

When another Agent finishes a task and the notification includes a reply, a green check marks the bubble. Expand it to read the reply. If Paseo shortened the text, a note points you to the sender’s chat for the full response. Errors, permission requests and notifications without a reply keep Paseo’s native controls.

Bubbles use the sender’s current name in Paseo or the name recorded in the message. When names, workspaces and projects match, a short ID distinguishes the senders. If neither name is available, the bubble displays `Agent #` followed by a short ID.

Select text in chat and click **Add to chat** to create a quote attachment in the same pane. Your draft stays intact. Click × to remove the card. The current Agent receives the full selection when you send.

| Key | Action |
| --- | --- |
| ↑ / ↓ | Move between files and Agents |
| Enter / Tab | Select the highlighted result |
| Esc | Close the entire picker |
| Backspace / Delete | Remove the selected mention in one edit |
| Shift + Enter | Insert a line break |

## Data and permissions

Paseo plugins run with the host user's permissions. Review the [client entry point](index.client.tsx) and [host entry point](index.server.ts) before installing on a shared host.

### Automatic titles

Island reads the host's metadata instructions and model selection. A hidden Agent receives up to 1,600 characters from the initial question and 800 from the final reply of the first turn. Island excludes reasoning and tool records from that prompt. In automatic mode, another available model may be tried if the first attempt fails.

Island asks the model to use the language of the user's first question. Your metadata instructions take priority for language and style. Titles must fit on one line and contain 3–60 characters. It archives the helper after each attempt and checks the title again before calling `paseo agent update`. The host must have `paseo` on its PATH. Existing conversations, manually named Agents and workspace titles are left alone.

### Other data

- **Usage** reads Paseo's cached reports. Island makes no separate quota requests to providers.
- **Agent references and quotes** go to the current conversation’s model as attachments. Island does not forward the prompt to the referenced Agent.
- **Colors** stay in local app storage.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The layout looks unchanged | Check that the plugin is running and approved, then select an Island theme. Changing themes affects the layout. The title setting is separate. |
| An account or quota is missing | Check which accounts are enabled in Paseo Usage. Pin the quota you want the ring to show. |
| The current Agent cannot contact a teammate | Check that you selected the Agent in the picker, the reference card is present and the current Agent has access to Paseo tools. |
| A new title did not appear | Check the host's title switch, metadata model and CLI availability. Inspect `paseo plugin logs island-paseo`. |

The layout and usage rings rely on Desktop UI details that can change between releases. When reporting a problem, include the Paseo version, operating system, theme and steps to reproduce it. Remove private conversation and account details from screenshots.

## Updates and removal

For a Git installation, check for updates and review them before applying.

```sh
paseo plugin update --check island-paseo
paseo plugin update island-paseo
```

To remove Island, first select a built-in theme, then run `paseo plugin remove island-paseo`. Removing the plugin does not revert titles already written to Paseo.

## Development

The [client](client/) handles layout, navigation, Usage and messaging. The [host](server/titles.ts) handles title generation. Use Paseo's theme colors, font sizes and native controls when extending the UI.

Run the [tests](tests/) with a recent Node.js version that supports TypeScript type stripping. The tests use sample data and do not call a model.

```sh
node --test tests/*.test.mjs
```
