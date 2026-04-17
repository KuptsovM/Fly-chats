<?php

namespace App\Http\Controllers;

use App\Models\Channel;
use App\Models\Message;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class MessageController extends Controller
{
    public function index(Channel $channel)
    {
        if ($channel->type !== 'text') {
            return response()->json(['error' => 'Not a text channel'], 400);
        }

        return response()->json($channel->messages()->with('user')->orderBy('created_at', 'asc')->get());
    }

    public function store(Request $request, Channel $channel)
    {
        $request->validate([
            'content' => 'required|string',
        ]);

        if ($channel->type !== 'text') {
            return response()->json(['error' => 'Not a text channel'], 400);
        }

        $message = $channel->messages()->create([
            'content' => $request->content,
            'user_id' => Auth::id(),
        ]);

        return response()->json($message->load('user'), 201);
    }
}
