<?php

namespace App\Http\Controllers;

use App\Models\Server;
use App\Models\Channel;
use Illuminate\Http\Request;

class ChannelController extends Controller
{
    public function index(Server $server)
    {
        return response()->json($server->channels);
    }

    public function store(Request $request, Server $server)
    {
        $request->validate([
            'name' => 'required|string|max:255',
            'type' => 'required|in:text,voice',
        ]);

        $channel = $server->channels()->create([
            'name' => $request->name,
            'type' => $request->type,
        ]);

        return response()->json($channel, 201);
    }
}
